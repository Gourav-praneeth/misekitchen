import { Dropdown } from './Dropdown'
import VideoInput from './VideoInput'
import { organizeVideo, recipeLinks, videoLink, type VideoInfo } from './videoRecipe'
import { useEffect, useState, type FormEvent } from 'react'
import { Link2, X } from 'lucide-react'
import Modal from './Modal'
import { Dish } from './Dish'
import { blank, cleanLink, fields, fromDetails, matches, mergeDetails, type Details } from './importModel'
import type { Recipe } from './types'
import type { RecipeMatch } from './recipeIntelligence'
import { persistImport } from './supabase'
import './recipeImport.css'

type Draft = { id: string; data: Details; selected: boolean; target?: Recipe; copy?: boolean; done?: boolean }
type Session = { link: string; items: Draft[]; index: number }
const keys = Object.keys(fields) as (keyof typeof fields)[]
function draft(data: Details, target?: Recipe): Draft {
  return { id: 'recipe-' + crypto.randomUUID(), selected: true, data, target }
}
function restore(key: string, editing?: Recipe): Session {
  try {
    const stored = sessionStorage.getItem(key)
    if (stored) return JSON.parse(stored)
  } catch {
    /* private browsing */
  }
  return {
    link: editing?.sourceUrl || '',
    items: editing?.details ? [draft(editing.details, editing)] : [],
    index: editing ? 0 : -1,
  }
}
export function RecipeImport({
  scope,
  kitchen,
  token,
  demo,
  recipes,
  editing,
  close,
  open,
  save,
}: {
  scope: string
  kitchen: string | null
  token: string
  demo: boolean
  recipes: RecipeMatch[]
  editing?: Recipe
  close: () => void
  open: (r: RecipeMatch) => void
  save: (r: Recipe) => void
}) {
  const key = 'mise:link:' + scope + ':' + (editing?.id || 'new')
  const [state, set] = useState(() => restore(key, editing))
  const { link, items, index } = state
  const [collection, setCollection] = useState<{ links: { name: string; url: string }[]; partial: Details[] } | null>(
    null,
  )
  const [caption, setCaption] = useState('')
  const [info, setInfo] = useState<VideoInfo | null>(null)
  const [scanning, setScanning] = useState(false)
  const video = info || videoLink(link)
  const [dish, setDish] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const item = items[index],
    data = item?.data,
    target = item?.target
  const selected = items.filter((i) => i.selected)
  const pending = items.filter((i) => i.selected && !i.done)
  const choices = data ? matches(data, recipes) : []
  const duplicate = choices.length > 0 && !target && !item.copy
  const changed = target?.details ? keys.filter((k) => target.details?.[k] !== data[k]) : []
  useEffect(() => {
    try {
      if (items.length) sessionStorage.setItem(key, JSON.stringify(state))
    } catch {
      /* retain in memory */
    }
  }, [state, key, items])
  function patch(p: Partial<Draft>, at = index) {
    set((s) => ({ ...s, items: s.items.map((v, i) => (i === at ? { ...v, ...p } : v)) }))
  }
  function clearDraft() {
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* storage unavailable */
    }
  }
  function exit() {
    clearDraft()
    close()
  }
  function dismiss() {
    if (
      !busy &&
      ((!items.length && !caption && !scanning) ||
        window.confirm('Discard unsaved recipe drafts? Saved recipes will stay in your kitchen.'))
    )
      exit()
  }
  function go(i: number) {
    warn('')
    set({ ...state, index: i })
  }
  function start(list: Details[]) {
    const rows = list.map((d) => draft(d))
    set({ link, items: rows, index: rows.length === 1 ? 0 : -1 })
  }
  async function preview(linked?: string) {
    if (scanning || busy) return
    const url = cleanLink(linked || (collection ? dish : link.trim()))
    if (!url) {
      warn('Enter a public http or https recipe link.')
      return
    }
    warn('')
    setBusy(true)
    try {
      async function read(url: string) {
        const response = await fetch('/api/import-recipe', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
          signal: AbortSignal.timeout(20000),
        })
        if (response.status === 429) throw Error('Too many previews. Try again in ten minutes.')
        if (response.status === 401) throw Error('Sign in to read a website.')
        if (!response.ok) throw Error()
        return await response.json()
      }
      if (video && !collection && !linked) {
        let meta = video
        if (!info && video.platform === 'YouTube' && token) {
          try {
            meta = (await read(video.url)).video || video
          } catch {
            /* Pasted text is still available offline. */
          }
        }
        setInfo(meta)
        const text = caption.trim() || meta.description || ''
        if (!text) {
          warn('No recipe text available from this link. Add a caption, transcript or file above.')
          return
        }
        const parsed = organizeVideo(meta, text)
        if (!caption.trim()) {
          setCaption(text)
          if (recipeLinks(text).length) {
            warn('The description includes links. Choose one above or preview again to use the text.')
            return
          }
        }
        if (!parsed.ingredients && !parsed.instructions) {
          warn('No clear ingredients or steps found. Add headings or enter details manually.')
          return
        }
        start([parsed])
        return
      }
      const { recipes: list, links } = await read(url)
      if (linked && video && list?.length)
        for (const d of list) {
          d.videoUrl = video.url
          d.creator = video.creator || ''
        }
      if (links?.length && !collection && !linked) {
        setCollection({ links, partial: list || [] })
        setDish('')
        return
      }
      if (links?.length) throw Error()
      if (!list?.length) throw Error()
      start(list)
    } catch (e) {
      warn(
        e instanceof Error && /^(Too many|Sign in)/.test(e.message)
          ? e.message
          : 'Could not read a recipe here. Check the link or enter the details manually.',
      )
    } finally {
      setBusy(false)
    }
  }
  function advance(saved: boolean) {
    if (!saved && !window.confirm('Skip and discard this recipe draft?')) return
    const next = items.findIndex((r, i) => i > index && r.selected && !r.done)
    const rows = items.map((r, i) => (i === index ? { ...r, done: saved, selected: saved } : r))
    if (next < 0) {
      exit()
    } else {
      set({ ...state, items: rows, index: next })
      warn('')
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || scanning) return
    if (!items.length) return preview()
    if (index < 0) {
      go(items.indexOf(pending[0]))
      return
    }
    if (duplicate) return
    setBusy(true)
    warn('')
    try {
      if (target && recipes.find((r) => r.id === target.id)?.revision !== target.revision)
        throw Error('This recipe changed. Compare the latest version or save a copy.')
      const recipe = fromDetails(data, target?.id || item.id, target)
      if (!demo && !kitchen) throw Error('Reconnect to your kitchen to save.')
      const saved = demo ? { ...recipe, revision: crypto.randomUUID() } : await persistImport(kitchen!, recipe, target)
      save(saved)
      advance(true)
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Save failed. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const previous = items.reduce((prev, r, i) => (i < index && r.selected && !r.done ? i : prev), -1)
  const missing = data ? keys.filter((k) => !data[k].trim()).map((k) => fields[k]) : []
  return (
    <Modal key={index + ':' + items.length + ':' + Boolean(collection)} label="Import recipe" onDismiss={dismiss}>
      <form className="modal link-import" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="eyebrow">
              <Link2 /> {data ? 'Recipe ' + (selected.indexOf(item) + 1) + ' of ' + selected.length : 'Recipes'}
            </span>
            <h2>
              {editing
                ? 'Edit recipe'
                : data
                  ? 'Review recipe'
                  : items.length
                    ? 'Choose recipes'
                    : 'Import from a link'}
            </h2>
          </div>
          <button type="button" aria-label="Close import" disabled={busy} onClick={dismiss}>
            <X />
          </button>
        </div>
        <fieldset disabled={busy}>
          {!items.length ? (
            <>
              <label>
                Recipe link
                <input
                  data-initial-focus={!collection || undefined}
                  type="url"
                  placeholder="https://…"
                  disabled={scanning}
                  value={link}
                  onChange={(e) => {
                    if (caption && video?.url !== videoLink(e.target.value)?.url) {
                      if (!window.confirm('Clear the current video text and change the link?')) return
                      setCaption('')
                    }
                    setInfo(null)
                    setCollection(null)
                    setDish('')
                    set({ ...state, link: e.target.value })
                    warn('')
                  }}
                  required
                />
              </label>
              {video && !collection ? (
                <VideoInput
                  key={video.url}
                  video={video}
                  caption={caption}
                  reading={setScanning}
                  change={(s) => {
                    setCaption(s)
                    warn('')
                  }}
                  link={(url) => void preview(url)}
                />
              ) : collection ? (
                <>
                  <p role="status">
                    This page links to individual recipes. Choose a dish to preview its ingredients and steps.
                  </p>
                  <label>
                    Recipe from this collection
                    <Dropdown
                      required
                      data-initial-focus
                      value={dish}
                      onValueChange={choice => {
                        setDish(choice)
                        warn('')
                      }}
                    >
                      <option value="">Choose from {collection.links.length} links</option>
                      {collection.links.map((choice) => (
                        <option key={choice.url} value={choice.url}>
                          {choice.name}
                        </option>
                      ))}
                    </Dropdown>
                  </label>
                  {collection.partial.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        warn('')
                        start(collection.partial)
                      }}
                    >
                      Review partial page details
                    </button>
                  )}
                </>
              ) : (
                <p>
                  Paste a recipe website, YouTube video, Short or Instagram Reel. Review the ingredients and steps
                  before saving.
                </p>
              )}
              {!scanning && cleanLink(link) && (
                <button
                  type="button"
                  onClick={() => {
                    warn('')
                    start([video ? organizeVideo(video, caption) : blank(cleanLink(dish || link))])
                  }}
                >
                  Enter details manually
                </button>
              )}
            </>
          ) : !data ? (
            items.map((r, i) => (
              <label className="link-choice" key={r.id}>
                <input
                  type="checkbox"
                  data-initial-focus={i === 0 || undefined}
                  checked={r.selected}
                  disabled={r.done}
                  onChange={(e) => patch({ selected: e.target.checked }, i)}
                />
                {r.data.name || 'Recipe ' + (i + 1)}{' '}
                {r.done ? ' · Saved' : matches(r.data, recipes).length ? ' · Already in Recipes' : ''}
              </label>
            ))
          ) : (
            <>
              <div className="link-source">
                <Dish recipe={fromDetails(data, item.id)} />
                <a href={data.url} target="_blank" rel="noreferrer">
                  {data.title || new URL(data.url).hostname} ↗
                </a>
              </div>
              {(data.videoUrl || videoLink(data.url)) && (
                <label>
                  Video creator
                  <input
                    value={data.creator || ''}
                    onChange={(e) => patch({ data: { ...data, creator: e.target.value } })}
                  />
                </label>
              )}
              {duplicate && (
                <div className="link-note">
                  <strong>Already in this kitchen</strong>
                  {choices.map((r) => (
                    <div key={r.id}>
                      <p>{r.name}</p>
                      <button
                        type="button"
                        onClick={() => {
                          open(r)
                        }}
                      >
                        Open saved recipe
                      </button>
                      {r.details && (
                        <button
                          type="button"
                          onClick={() => patch({ target: r, data: mergeDetails(r.details!, data) })}
                        >
                          Review update
                        </button>
                      )}
                    </div>
                  ))}
                  <button type="button" onClick={() => patch({ copy: true })}>
                    Save as separate copy
                  </button>
                </div>
              )}
              {target && (
                <div className="link-note">
                  Updating {target.name}. Ingredient changes can affect planned groceries.
                  {changed.length > 0 && (
                    <details>
                      <summary>Compare {changed.length} changed fields</summary>
                      {changed.map((k) => (
                        <p key={k}>
                          {fields[k]} · was {target.details?.[k] || 'blank'}
                          <button type="button" onClick={() => patch({ data: { ...data, [k]: target.details?.[k] } })}>
                            Keep saved value
                          </button>
                        </p>
                      ))}
                    </details>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      warn('')
                      patch({ target: undefined, copy: true })
                    }}
                  >
                    Save as separate copy
                  </button>
                  {error && choices.some((r) => r.id === target.id) && (
                    <button
                      type="button"
                      onClick={() => {
                        warn('')
                        patch({ target: choices.find((r) => r.id === target.id) })
                      }}
                    >
                      Compare latest
                    </button>
                  )}
                </div>
              )}
              {data.review.map((s) => (
                <p className="link-note" key={s}>
                  {s}
                </p>
              ))}
              {missing.length > 0 && <p>Missing · {missing.join(', ')}. You can save these blank.</p>}
              <div className="link-fields">
                {keys.map((k) => {
                  const multiline = ['ingredients', 'instructions', 'description', 'nutrition'].includes(k)
                  const props = {
                    value: data[k],
                    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                      patch({ data: { ...data, [k]: e.target.value } }),
                  }
                  return (
                    <label key={k} className={multiline || ['name', 'image'].includes(k) ? 'wide' : ''}>
                      {fields[k]}
                      {multiline ? (
                        <textarea {...props} rows={k === 'description' ? 2 : 5} placeholder="One entry per line" />
                      ) : (
                        <input
                          {...props}
                          data-initial-focus={k === 'name' || undefined}
                          type={k === 'servings' ? 'number' : 'text'}
                          min="1"
                          max="10000"
                          placeholder={['prep', 'cook', 'total'].includes(k) ? 'Minutes' : undefined}
                        />
                      )}
                    </label>
                  )
                })}
              </div>
              <p>
                Use one ingredient or step per line. Start section headings with # followed by a space. Only clear
                quantities scale.
              </p>
            </>
          )}
        </fieldset>
        <div className="link-footer">
          {error && <p role="alert">{error}</p>}
          <span role="status">
            {busy
              ? data
                ? 'Saving…'
                : 'Reading recipe…'
              : data
                ? 'Recipe ' + (selected.indexOf(item) + 1) + ' of ' + selected.length
                : ''}
          </span>
          <div>
            {items.length > 0 && !editing && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (previous >= 0 || (index >= 0 && items.length > 1)) go(previous)
                  else if (confirm('Discard drafts and return to the link?')) {
                    set({ link, index: -1, items: [] })
                    clearDraft()
                    warn('')
                  }
                }}
              >
                Back
              </button>
            )}
            {data && items.length > 1 && (
              <button type="button" disabled={busy} onClick={() => advance(false)}>
                Skip
              </button>
            )}
            <button
              type="submit"
              className="primary-button"
              disabled={
                busy ||
                scanning ||
                (!items.length && !!collection && !dish) ||
                duplicate ||
                (!!items.length && !pending.length)
              }
            >
              {!items.length
                ? 'Preview'
                : !data
                  ? 'Review selected'
                  : pending.length > 1
                    ? 'Save and continue'
                    : target
                      ? 'Save changes'
                      : 'Save recipe'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
