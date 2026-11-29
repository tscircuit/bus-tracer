import type {
  BusTracerSimpleRouteJson,
  RoutePoint,
  SimplifiedPcbTrace,
} from "./types"

export type Point = { x: number; y: number }

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export const pointToSegmentDistance = (point: Point, a: Point, b: Point) => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return distance(point, a)

  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared),
  )
  return distance(point, { x: a.x + t * dx, y: a.y + t * dy })
}

export const pointToPolylineDistance = (point: Point, polyline: Point[]) => {
  if (polyline.length === 0) return 0
  if (polyline.length === 1) return distance(point, polyline[0]!)

  let minimum = Number.POSITIVE_INFINITY
  for (let index = 0; index < polyline.length - 1; index++) {
    minimum = Math.min(
      minimum,
      pointToSegmentDistance(point, polyline[index]!, polyline[index + 1]!),
    )
  }
  return minimum
}

const rotateIntoObstacleSpace = (
  point: Point,
  center: Point,
  ccwRotationDegrees = 0,
) => {
  if (!ccwRotationDegrees) return point
  const radians = (-ccwRotationDegrees * Math.PI) / 180
  const dx = point.x - center.x
  const dy = point.y - center.y
  return {
    x: center.x + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: center.y + dx * Math.sin(radians) + dy * Math.cos(radians),
  }
}

export const isPointInsideObstacle = (
  point: Point,
  obstacle: BusTracerSimpleRouteJson["obstacles"][number],
  padding = 0,
) => {
  const rotated = rotateIntoObstacleSpace(
    point,
    obstacle.center,
    obstacle.ccwRotationDegrees,
  )
  return (
    Math.abs(rotated.x - obstacle.center.x) <= obstacle.width / 2 + padding &&
    Math.abs(rotated.y - obstacle.center.y) <= obstacle.height / 2 + padding
  )
}

export const simplifyRoutePoints = (points: RoutePoint[]): RoutePoint[] => {
  const deduplicated: RoutePoint[] = []
  for (const point of points) {
    const previous = deduplicated.at(-1)
    if (
      previous &&
      previous.x === point.x &&
      previous.y === point.y &&
      previous.layer === point.layer
    ) {
      continue
    }
    deduplicated.push(point)
  }

  if (deduplicated.length < 3) return deduplicated
  const simplified = [deduplicated[0]!]
  for (let index = 1; index < deduplicated.length - 1; index++) {
    const previous = simplified.at(-1)!
    const current = deduplicated[index]!
    const next = deduplicated[index + 1]!
    if (previous.layer !== current.layer || current.layer !== next.layer) {
      simplified.push(current)
      continue
    }
    const dx1 = current.x - previous.x
    const dy1 = current.y - previous.y
    const dx2 = next.x - current.x
    const dy2 = next.y - current.y
    const cross = dx1 * dy2 - dy1 * dx2
    const dot = dx1 * dx2 + dy1 * dy2
    if (Math.abs(cross) > 1e-9 || dot < -1e-9) simplified.push(current)
  }
  simplified.push(deduplicated.at(-1)!)
  return simplified
}

export const getOffsetPolyline = (
  points: RoutePoint[],
  offset: number,
): RoutePoint[] =>
  points.map((point, index) => {
    const previous =
      points[index - 1]?.layer === point.layer ? points[index - 1] : undefined
    const next =
      points[index + 1]?.layer === point.layer ? points[index + 1] : undefined
    const getNormal = (from: Point, to: Point) => {
      const dx = to.x - from.x
      const dy = to.y - from.y
      const magnitude = Math.hypot(dx, dy) || 1
      return { x: -dy / magnitude, y: dx / magnitude }
    }
    const previousNormal = previous ? getNormal(previous, point) : undefined
    const nextNormal = next ? getNormal(point, next) : undefined
    let normal = previousNormal ?? nextNormal ?? { x: 0, y: 0 }
    let scale = offset
    if (previousNormal && nextNormal) {
      const miter = {
        x: previousNormal.x + nextNormal.x,
        y: previousNormal.y + nextNormal.y,
      }
      const miterMagnitude = Math.hypot(miter.x, miter.y)
      if (miterMagnitude > 1e-9) {
        normal = {
          x: miter.x / miterMagnitude,
          y: miter.y / miterMagnitude,
        }
        const projection =
          normal.x * previousNormal.x + normal.y * previousNormal.y
        if (Math.abs(projection) > 1e-6) scale = offset / projection
      }
    }
    return {
      x: point.x + normal.x * scale,
      y: point.y + normal.y * scale,
      layer: point.layer,
    }
  })

export const getPolylineLength = (points: Point[]) => {
  let length = 0
  for (let index = 0; index < points.length - 1; index++) {
    length += distance(points[index]!, points[index + 1]!)
  }
  return length
}

export const countSameLayerTraceCrossings = (traces: SimplifiedPcbTrace[]) => {
  const segments = traces.flatMap((trace) =>
    trace.route.slice(0, -1).flatMap((first, index) => {
      const second = trace.route[index + 1]!
      if (first.route_type === "wire" && second.route_type === "wire") {
        if (first.layer !== second.layer) return []
        return [
          {
            first: { x: first.x, y: first.y },
            second: { x: second.x, y: second.y },
            layer: first.layer,
            connectionName: trace.connection_name,
          },
        ]
      }
      if (first.route_type === "wire" && second.route_type === "via") {
        if (
          second.from_layer !== first.layer &&
          second.to_layer !== first.layer
        ) {
          return []
        }
        return [
          {
            first: { x: first.x, y: first.y },
            second: { x: second.x, y: second.y },
            layer: first.layer,
            connectionName: trace.connection_name,
          },
        ]
      }
      if (first.route_type === "via" && second.route_type === "wire") {
        if (
          first.from_layer !== second.layer &&
          first.to_layer !== second.layer
        ) {
          return []
        }
        return [
          {
            first: { x: first.x, y: first.y },
            second: { x: second.x, y: second.y },
            layer: second.layer,
            connectionName: trace.connection_name,
          },
        ]
      }
      return []
    }),
  )

  let crossings = 0
  for (let firstIndex = 0; firstIndex < segments.length; firstIndex++) {
    for (
      let secondIndex = firstIndex + 1;
      secondIndex < segments.length;
      secondIndex++
    ) {
      const first = segments[firstIndex]!
      const second = segments[secondIndex]!
      if (
        first.connectionName === second.connectionName ||
        first.layer !== second.layer
      ) {
        continue
      }
      if (
        segmentsStrictlyIntersect(
          first.first,
          first.second,
          second.first,
          second.second,
        )
      ) {
        crossings++
      }
    }
  }
  return crossings
}

const segmentsStrictlyIntersect = (a: Point, b: Point, c: Point, d: Point) => {
  const orientation = (first: Point, second: Point, third: Point) =>
    (second.x - first.x) * (third.y - first.y) -
    (second.y - first.y) * (third.x - first.x)
  const epsilon = 1e-8
  return (
    orientation(a, b, c) * orientation(a, b, d) < -epsilon &&
    orientation(c, d, a) * orientation(c, d, b) < -epsilon
  )
}
