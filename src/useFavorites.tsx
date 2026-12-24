import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import { supabase } from './supabase'
import type { RecipeMatch } from './recipeIntelligence'

export function useFavorites(user?: string, kitchen?: string | null) {
  const key = JSON.stringify([user, kitchen])
  const [ids, setIds] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let active = true
    async function load() {
      if (user && kitchen && supabase) {
        const { data, error } = await supabase
          .from('recipe_favorites')
          .select('recipe_id')
          .eq('user_id', user)
          .eq('household_id', kitchen)
        if (!active) return
        if (error) {
          setMessage('Favorites unavailable. Retry by reopening Recipes.')
          return
        }
        setIds(data.map((row) => row.recipe_id))
      } else if (!user) {
        try {
          const list = JSON.parse(localStorage.getItem('mise-stars-' + key) || '[]')
          setIds(Array.isArray(list) ? list : [])
        } catch {
          setMessage('Saved favorites could not be loaded.')
        }
      } else return
      setBusy(false)
    }
    void load()
    return () => {
      active = false
    }
  }, [user, kitchen, key])
  async function toggle(id: string) {
    const remove = ids.includes(id)
    const next = remove ? ids.filter((x) => x !== id) : [...ids, id]
    if (user && kitchen && supabase) {
      setBusy(true)
      const row = { user_id: user, household_id: kitchen, recipe_id: id }
      const table = supabase.from('recipe_favorites')
      const { error } = await (remove ? table.delete().match(row) : table.upsert(row))
      setBusy(false)
      if (error) {
        setMessage('Favorite could not be saved. Try again.')
        return
      }
    } else if (!user) {
      try {
        localStorage.setItem('mise-stars-' + key, JSON.stringify(next))
      } catch {
        setMessage('Could not save favorites in this browser.')
        return
      }
    } else return
    setIds(next)
    setMessage('')
  }
  function heart(r: RecipeMatch) {
    const saved = ids.includes(r.id)
    return (
      <button
        type="button"
        className="dish-star"
        disabled={busy}
        aria-pressed={saved}
        aria-label={'Favorite ' + r.name}
        onClick={() => void toggle(r.id)}
      >
        <Heart size={19} fill={saved ? 'currentColor' : 'none'} />
      </button>
    )
  }
  return { ids, heart, message }
}
