import { useCallback, useEffect, useRef, useState } from 'react'

// Returning from consent can overlap a slow status check started before login.
// Only the newest request may update the badges.
export function useChannelList(load, field) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const revision = useRef(0)
  const refresh = useCallback(async () => {
    const check = ++revision.current
    try {
      const result = await load()
      if (check === revision.current) { setItems(result[field] || []); setError('') }
    } catch (e) {
      if (check === revision.current) { setItems(null); setError(e.message) }
    }
  }, [load, field])
  useEffect(() => {
    refresh()
    const onReturn = () => { if (!document.hidden) refresh() }
    document.addEventListener('visibilitychange', onReturn)
    return () => { revision.current++; document.removeEventListener('visibilitychange', onReturn) }
  }, [refresh])
  return { items, error, refresh }
}
