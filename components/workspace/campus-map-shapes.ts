export const campusMapWidth = 640
export const campusMapHeight = 440

// Hit areas use the same coordinates and IDs as public/campus-map.svg.
export const campusMapShapes = [
  { id: "library", label: "Library", x: 36, y: 55, width: 239, height: 68 },
  {
    id: "lecture-a",
    label: "Lecture Block A",
    x: 36,
    y: 139,
    width: 239,
    height: 66,
  },
  {
    id: "auditorium",
    label: "Auditorium",
    x: 330,
    y: 55,
    width: 274,
    height: 68,
  },
  {
    id: "lecture-b",
    label: "Lecture Block B",
    x: 330,
    y: 139,
    width: 274,
    height: 66,
  },
  { id: "car-park", label: "Car park", x: 36, y: 257, width: 130, height: 111 },
  {
    id: "security",
    label: "Security desk",
    x: 176,
    y: 293,
    width: 99,
    height: 75,
  },
  { id: "canteen", label: "Canteen", x: 330, y: 257, width: 123, height: 111 },
  {
    id: "sports",
    label: "Sports area",
    x: 464,
    y: 257,
    width: 140,
    height: 111,
  },
] as const

export type CampusShapeId = (typeof campusMapShapes)[number]["id"]
