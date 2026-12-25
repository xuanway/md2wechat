export function constrainCaptureRect(start, point, ratio, bounds) {
  if (!Number.isFinite(ratio) || ratio <= 0) return null
  const directionX = point.x >= start.x ? 1 : -1
  const directionY = point.y >= start.y ? 1 : -1
  let width = Math.abs(point.x - start.x)
  let height = Math.abs(point.y - start.y)
  if (!width && !height) return null

  if (width / (height || Number.EPSILON) > ratio) height = width / ratio
  else width = height * ratio

  const maxWidth = directionX > 0 ? bounds.right - start.x : start.x - bounds.left
  const maxHeight = directionY > 0 ? bounds.bottom - start.y : start.y - bounds.top
  const scale = Math.min(1, maxWidth / width, maxHeight / height)
  if (!Number.isFinite(scale) || scale <= 0) return null
  width *= scale
  height *= scale
  return {
    left: directionX > 0 ? start.x : start.x - width,
    top: directionY > 0 ? start.y : start.y - height,
    width,
    height,
  }
}
