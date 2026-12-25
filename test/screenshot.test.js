import test from 'node:test'
import assert from 'node:assert/strict'
import { constrainCaptureRect } from '../src/screenshot-geometry.js'

test('capture selection keeps the requested ratio inside the viewport bounds', () => {
  const bounds = { left: 0, top: 0, right: 500, bottom: 300 }
  const rect = constrainCaptureRect({ x: 100, y: 80 }, { x: 300, y: 180 }, 2.35, bounds)

  assert.ok(rect)
  assert.ok(Math.abs(rect.width / rect.height - 2.35) < 1e-10)
  assert.ok(rect.left >= bounds.left && rect.top >= bounds.top)
  assert.ok(rect.left + rect.width <= bounds.right)
  assert.ok(rect.top + rect.height <= bounds.bottom)
})

test('capture selection supports reverse drags and clips at the window edge', () => {
  const bounds = { left: 0, top: 0, right: 200, bottom: 120 }
  const rect = constrainCaptureRect({ x: 180, y: 25 }, { x: 80, y: 15 }, 2, bounds)

  assert.ok(rect)
  assert.equal(rect.left, 130)
  assert.equal(rect.top, 0)
  assert.equal(rect.width, 50)
  assert.equal(rect.height, 25)
  assert.ok(rect.left + rect.width <= bounds.right)
  assert.ok(rect.top + rect.height <= bounds.bottom)
})

test('capture selection rejects invalid ratios and empty drags', () => {
  const bounds = { left: 0, top: 0, right: 200, bottom: 120 }
  assert.equal(constrainCaptureRect({ x: 20, y: 20 }, { x: 20, y: 20 }, 2, bounds), null)
  assert.equal(constrainCaptureRect({ x: 20, y: 20 }, { x: 80, y: 50 }, 0, bounds), null)
})
