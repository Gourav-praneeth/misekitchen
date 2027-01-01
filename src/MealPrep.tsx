import { Dish } from './Dish'
import type { RecipeMatch } from './recipeIntelligence'
import type { GroceryItem } from './types'

export function PrepNotes({ recipe }: { recipe: RecipeMatch }) {
  const prep = recipe.mealPrep
  if (!prep) return null
  return <>
    <span className="prep-time">
      {prep.minutes} min prep
      {recipe.time > prep.minutes && ' · ' + recipe.time + ' min total'}
      {prep.overnight && ' + overnight chill'}
      {' · '}{recipe.servings} {recipe.servings === 1 ? 'serving' : 'servings'}
    </span>
    <span className="prep-storage">{prep.guidance}</span>
  </>
}

export function MealPrep({ recipes, open, plan, review }: {
  recipes: RecipeMatch[]
  open: (recipe: RecipeMatch) => void
  plan: (recipe: RecipeMatch) => void
  review: (items: GroceryItem[]) => void
}) {
  return <section className="prep-list">
    <h2>Healthy &amp; easy meal prep</h2>
    <p>Compare make-ahead recipes with what’s in your kitchen. Check quantities before you start.</p>
    {recipes.map(recipe => {
      const missing = recipe.missing.map(item => item.name)
      const available = recipe.ingredients.map(item => item.name).filter(name => !missing.includes(name))
      return <article key={recipe.id}>
        <div>
          <button className="prep-title" onClick={() => open(recipe)}>
            <Dish recipe={recipe} />{recipe.name}
          </button>
          <PrepNotes recipe={recipe} />
        </div>
        <div className="prep-stock">
          <p><strong>On hand ({available.length})</strong> {available.join(', ') || 'None'}</p>
          <p><strong>Missing ({missing.length})</strong> {missing.join(', ') || 'Nothing to buy'}</p>
          {!!recipe.preferenceWarnings.length && <p className="plan-alert">{recipe.preferenceWarnings.join(' · ')}</p>}
          {recipe.planned && <p>{recipe.planned === 'today' ? 'Planned today' : 'Planned this week or next'}</p>}
        </div>
        <div className="prep-actions">
          <button className="secondary-button" aria-label={'Plan ' + recipe.name} onClick={() => plan(recipe)}>Plan meal</button>
          {!!missing.length && <button className="dish-link" onClick={() => review(recipe.missing)}>Review groceries</button>}
        </div>
      </article>
    })}
  </section>
}
