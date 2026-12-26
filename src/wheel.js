// Amplify fine trackpad steps without multiplying the size of a mouse wheel notch.
export function wheelScale({ deltaMode, deltaY }) {
  const d = deltaY * (deltaMode === 1 ? 20 : deltaMode === 2 ? 120 : 1)
  const amount = Math.min(0.45, Math.abs(d) * 0.002 + Math.min(Math.abs(d), 10) * 0.006)
  return Math.exp(-Math.sign(d) * amount)
}
