/**
 * Shared pointer drag-and-drop controller with a 6px tap-vs-drag threshold.
 * Reused by both the truck Workshop and the Pallet Packing screen.
 */

export interface DragSession<T> {
  payload: T
  x: number
  y: number
  startX: number
  startY: number
  moved: boolean
}

export interface DragHooks<T> {
  onFirstMove?: (session: DragSession<T>) => void
  onMove?: (session: DragSession<T>) => void
  onEnd: (session: DragSession<T>, cancelled: boolean) => void
}

export interface DragController<T> {
  readonly current: DragSession<T> | null
  begin: (e: PointerEvent, payload: T) => void
  destroy: () => void
}

const DRAG_THRESHOLD_PX = 6

/** Create a pointer drag controller that cleans up its window listeners on `destroy()`. */
export function createDragController<T>(hooks: DragHooks<T>): DragController<T> {
  let session: DragSession<T> | null = null

  const move = (e: PointerEvent) => {
    if (!session) return
    session.x = e.clientX
    session.y = e.clientY
    if (!session.moved && Math.hypot(e.clientX - session.startX, e.clientY - session.startY) > DRAG_THRESHOLD_PX) {
      session.moved = true
      hooks.onFirstMove?.(session)
    }
    hooks.onMove?.(session)
  }

  const end = (e: PointerEvent) => {
    if (!session) return
    const finished = session
    session = null
    hooks.onEnd(finished, e.type === 'pointercancel')
  }

  addEventListener('pointermove', move)
  addEventListener('pointerup', end)
  addEventListener('pointercancel', end)

  return {
    get current() { return session },
    begin(e: PointerEvent, payload: T) {
      if (e.button !== 0 || session) return
      e.preventDefault()
      session = { payload, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false }
    },
    destroy() {
      session = null
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    },
  }
}
