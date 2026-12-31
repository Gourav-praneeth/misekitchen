import { useState } from 'react'
import { Check, Minus, Plus, Trash2, X } from 'lucide-react'
import Modal from './Modal'
import { Dish } from './Dish'
import { convertedId, isQuick, quickMeal } from './mealActions'
import { isMealTemplate } from './mealPlanner'
import type { MealPlanTemplate, MealPlanTemplateEntry, Recipe } from './types'

type DraftDish = { key: string; entry: MealPlanTemplateEntry; added?: Recipe }

export default function MealTemplateEditor({ original, templates, recipes, onSave, onClose }: {
  original: MealPlanTemplate
  templates: MealPlanTemplate[]
  recipes: Recipe[]
  onSave: (template: MealPlanTemplate, added: Recipe[]) => void
  onClose: () => void
}) {
  const [name, setName] = useState(original.name)
  const [rows, setRows] = useState<DraftDish[]>(() => original.entries.map((entry, i) => ({key: String(i), entry})))
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const current = templates.find(t => t.id === original.id)
  const stale = !current || current.name !== original.name || JSON.stringify(current.entries) !== JSON.stringify(original.entries)
  const duplicate = templates.some(t => t.id !== original.id && isMealTemplate(t) && t.name.toLowerCase() === name.trim().toLowerCase())
  const term = query.trim().toLowerCase()
  const choices = recipes.filter(r => !isQuick(r) || !recipes.some(other => other.id === convertedId(r.id)))
  const matches = choices.filter(r => r.name.toLowerCase().includes(term))
  const lookup = (row: DraftDish) => row.added ?? recipes.find(r => r.id === row.entry.recipeId)
  const unavailable = rows.some(row => !lookup(row))
  const invalid = rows.some(row => lookup(row)?.servings &&
    (!Number.isInteger(row.entry.servings) || row.entry.servings < 1 || row.entry.servings > 10000))
  const blocked = stale || duplicate || !name.trim() || !rows.length || unavailable || invalid || adding

  function add(recipe: Recipe, created = false) {
    const entry: MealPlanTemplateEntry = {
      scope: 'meal', dayOffset: 0, mealSlot: original.entries[0].mealSlot,
      recipeId: recipe.id, servings: recipe.servings,
    }
    setRows([...rows, {entry, key: crypto.randomUUID(), added: created ? recipe : undefined}])
    setQuery('')
    setAdding(false)
  }

  function update(row: DraftDish, patch: Partial<MealPlanTemplateEntry>) {
    setRows(rows.map(item => item === row ? {...item, entry: {...item.entry, ...patch}} : item))
  }

  return <Modal label="Edit meal template" onDismiss={onClose}>
    <form className="modal template-editor" onSubmit={event => {
      event.preventDefault()
      if (blocked) return
      onSave({...original, name: name.trim(), entries: rows.map(row => row.entry)},
        rows.flatMap(row => row.added ? [row.added] : []))
    }}>
      <div className="modal-head">
        <div><h2>Edit meal template</h2><p>Changes apply the next time you use this template.</p></div>
        <button type="button" aria-label="Close editor" onClick={onClose}><X /></button>
      </div>
      <label>Template name<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="template-dishes-title">
        <h3>Dishes ({rows.length})</h3>
        <button type="button" className="add-dish" aria-expanded={adding}
          onClick={() => { setAdding(!adding); setQuery('') }}>
          {adding ? <><X size={16} /> Close search</> : <><Plus size={16} /> Add dish</>}
        </button>
      </div>
      {adding && <div className="template-search">
        <input autoFocus type="search" aria-label="Find a dish" placeholder="Search or type a new dish"
          maxLength={100} value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') e.preventDefault()
            if (e.key === 'Escape') { e.preventDefault(); setAdding(false); setQuery('') }
          }} />
        <div>
          {term && !matches.some(r => r.name.toLowerCase() === term) &&
            <button type="button" onClick={() => add(quickMeal(query), true)}>Add “{query.trim()}” by name</button>}
          {matches.map(r => {
            const included = rows.some(row => row.entry.recipeId === r.id)
            return <button type="button" key={r.id} disabled={included} onClick={() => add(r)}>
              <Dish recipe={r} />{r.name}{included && <Check size={16} aria-label="Already included" />}
            </button>
          })}
        </div>
      </div>}
      {rows.map(row => {
        const recipe = lookup(row)
        const label = recipe?.name || 'Unavailable dish'
        const count = row.entry.servings
        return <div className="template-dish" key={row.key}>
          <div className="template-dish-name">
            {recipe && <Dish recipe={recipe} />}<strong>{label}</strong>
            <button type="button" aria-label={'Remove ' + label} onClick={() => setRows(rows.filter(r => r !== row))}>
              <Trash2 size={16} />
            </button>
          </div>
          {recipe && <div className="template-dish-settings">
            <label><input type="checkbox" checked={!!row.entry.leftover}
              onChange={e => update(row, {leftover: e.target.checked})} /> Leftovers</label>
            {recipe.servings ? <div className="meal-stepper">
              <button type="button" aria-label={'Decrease servings for ' + label} disabled={count <= 1}
                onClick={() => update(row, {servings: count - 1})}><Minus size={16} /></button>
              <input type="number" inputMode="numeric" required min={1} max={10000} step={1}
                aria-label={'Servings for ' + label} value={count || ''} onChange={e => update(row, {servings: Number(e.target.value)})}/>
              <button type="button" aria-label={'Increase servings for ' + label} disabled={count >= 10000}
                onClick={() => update(row, {servings: count + 1})}><Plus size={16} /></button>
            </div> : <span>As written</span>}
          </div>}
        </div>
      })}
      <div className="plan-preview" role="status">
        {stale ? 'This template changed. Reopen it to see the latest version.'
          : duplicate ? 'Choose a different template name.'
          : !rows.length ? 'Add at least one dish to save.'
          : unavailable ? 'Remove unavailable dishes before saving.'
          : invalid ? 'Enter whole servings from 1 to 10,000.' : null}
      </div>
      <footer>
        <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary-button" disabled={blocked}>Save changes</button>
      </footer>
    </form>
  </Modal>
}
