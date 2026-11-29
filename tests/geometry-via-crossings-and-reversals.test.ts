import { expect, test } from "bun:test"
import {
  countSameLayerTraceCrossings,
  simplifyRoutePoints,
} from "../lib/geometry"

test("simplifyRoutePoints preserves 180-degree collinear turnaround vertices while merging forward collinear steps", () => {
  const turnaround = simplifyRoutePoints([
    { x: 0, y: 0, layer: "top" },
    { x: 5, y: 0, layer: "top" },
    { x: 2, y: 0, layer: "top" },
  ])
  expect(turnaround).toEqual([
    { x: 0, y: 0, layer: "top" },
    { x: 5, y: 0, layer: "top" },
    { x: 2, y: 0, layer: "top" },
  ])

  const forward = simplifyRoutePoints([
    { x: 0, y: 0, layer: "top" },
    { x: 2, y: 0, layer: "top" },
    { x: 5, y: 0, layer: "top" },
  ])
  expect(forward).toEqual([
    { x: 0, y: 0, layer: "top" },
    { x: 5, y: 0, layer: "top" },
  ])
})

test("countSameLayerTraceCrossings detects crossings on wire segments entering and exiting vias", () => {
  const crossings = countSameLayerTraceCrossings([
    {
      type: "pcb_trace",
      pcb_trace_id: "trace_a",
      connection_name: "NET_A",
      route: [
        { route_type: "wire", x: 0, y: 0, width: 0.15, layer: "top" },
        {
          route_type: "via",
          x: 4,
          y: 0,
          from_layer: "top",
          to_layer: "bottom",
        },
        { route_type: "wire", x: 4, y: 4, width: 0.15, layer: "bottom" },
      ],
    },
    {
      type: "pcb_trace",
      pcb_trace_id: "trace_b",
      connection_name: "NET_B",
      route: [
        { route_type: "wire", x: 2, y: -2, width: 0.15, layer: "top" },
        { route_type: "wire", x: 2, y: 2, width: 0.15, layer: "top" },
      ],
    },
    {
      type: "pcb_trace",
      pcb_trace_id: "trace_c",
      connection_name: "NET_C",
      route: [
        { route_type: "wire", x: 2, y: 2, width: 0.15, layer: "bottom" },
        { route_type: "wire", x: 6, y: 2, width: 0.15, layer: "bottom" },
      ],
    },
  ])

  expect(crossings).toBe(2)
})
