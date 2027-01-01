import { useState } from 'react'
import { Dish } from './Dish'
import type { RecipeMatch } from './recipeIntelligence'
export function RecipeShelf({
  title,
  items,
  open,
  plan,
  star,
}: {
  title: string
  items: RecipeMatch[]
  open: (r: RecipeMatch) => void
  plan: (r: RecipeMatch) => void
  star: (r: RecipeMatch) => React.ReactNode
}) {
  const [all, setAll] = useState(false)
  if (!items.length) return null
  return (
    <section className="dish-shelf">
      <h2>{title}</h2>
      {items.slice(0, all ? undefined : 3).map((r) => (
        <div key={r.id} className="dish-row">
          <button onClick={() => open(r)}>
            <Dish recipe={r} />
            <span>
              {r.name}
              <small>
                {r.time?r.time+' min · ':''}{!r.ingredients.length?'Ingredients not added':r.missing.length ? r.missing.length + ' missing' : r.mealPrep?.overnight ? 'Ready to prep' : 'Ready now'}
              </small>
            </span>
          </button>
          {star(r)}
          <button aria-label={'Plan ' + r.name} onClick={() => plan(r)}>
            Plan
          </button>
        </div>
      ))}
      {items.length > 3 && (
        <button className="dish-link" onClick={() => setAll(!all)}>
          {all ? 'Show less' : 'Show all ' + items.length}
        </button>
      )}
    </section>
  )
}
