# The form-renderer engine

Back to the form renderer: ../form-renderer.md

`actionForm.js`, the dependency-free engine that applies every rule of the form-renderer page; copy it whole.

```js
// actionForm.js — one engine for every action of every app. No dependencies.
// keys(parent) visible keys in order | optionalKeys(parent) + reveal(key) "More options" | field(key) block + flags
// value / setValue (clears dependents) | await options(key, { search, paginate }) for a picker
// await children(key) for a keyed group | validate() missing keys | toInputData()
// evalCondition(expr, context) reads a visibilityCondition; it never runs one.

// evalCondition reads a condition as an expression over context only: no eval, no globals, no prototypes. It knows
// members, comparisons, && || ?? ! ?: typeof in, literals, arrays, arrow functions and the calls in GLOBALS and METHODS;
// anything else, or any error, is false, as the builder treats an error.
export function evalCondition(expr, context) {
  const BIN = { '??': 1, '||': 1, '&&': 2, '===': 3, '!==': 3, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, in: 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 }
  const PUNCT = ['?.', '=>', '===', '!==', '==', '!=', '<=', '>=', '&&', '||', '??', '(', ')', '[', ']', '.', ',', '?', ':', '!', '<', '>', '+', '-', '*', '/', '%']
  const BLOCKED = ['constructor', '__proto__', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__']
  const GLOBALS = { Array: { isArray: Array.isArray }, JSON: { parse: JSON.parse }, Object: { keys: Object.keys, values: Object.values, entries: Object.entries }, String, Number, Boolean }
  const METHODS = {
    string: ['includes', 'startsWith', 'endsWith', 'trim', 'toLowerCase', 'toUpperCase', 'split', 'indexOf', 'slice', 'concat', 'replace'],
    array: ['includes', 'some', 'every', 'find', 'filter', 'map', 'flatMap', 'join', 'concat', 'slice', 'indexOf']
  }
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
  const fail = () => { throw new Error('unreadable condition') }
  const tokenize = (src) => { // numbers, strings, identifiers, punctuation; comments and whitespace skipped
    const toks = []
    for (let i = 0; i < src.length; ) {
      const c = src[i], rest = src.slice(i)
      if (/\s/.test(c)) { i++; continue }
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); if (i < 0) fail(); i += 2; continue }
      const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(rest)
      if (num) { toks.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue }
      if (c === "'" || c === '"' || c === '\x60') {
        let s = '', j = i + 1
        for (; j < src.length && src[j] !== c; j++) {
          if (src[j] === '\\') { j++; s += { n: '\n', t: '\t', r: '\r' }[src[j]] || src[j] }
          else if (c === '\x60' && src[j] === '$' && src[j + 1] === '{') fail()
          else s += src[j]
        }
        if (j >= src.length) fail()
        toks.push({ t: 'str', v: s }); i = j + 1; continue
      }
      const id = /^[A-Za-z_$][\w$]*/.exec(rest)
      if (id) { toks.push({ t: 'id', v: id[0] }); i += id[0].length; continue }
      const op = PUNCT.find((x) => rest.startsWith(x))
      if (!op) fail()
      toks.push({ t: 'op', v: op }); i += op.length
    }
    return toks
  }
  const parse = (toks) => {
    let p = 0
    const at = (v) => toks[p] && toks[p].v === v && toks[p].t !== 'str' ? toks[p] : null
    const take = (v) => { if (!at(v)) fail(); return toks[p++] }
    const expr = () => { const test = bin(0); if (!at('?')) return test; p++; const a = expr(); take(':'); return { k: 'cond', test, a, b: expr() } }
    const bin = (min) => {
      let left = unary()
      for (;;) {
        const tok = toks[p], prec = tok && tok.t !== 'str' && own(BIN, tok.v) && BIN[tok.v]
        if (!prec || prec <= min) return left
        p++
        left = { k: 'bin', op: tok.v, l: left, r: bin(prec) }
      }
    }
    const unary = () => {
      if (at('!')) { p++; return { k: 'not', e: unary() } }
      if (at('-') || at('+')) return { k: 'sign', op: toks[p++].v, e: unary() }
      if (at('typeof') && toks[p].t === 'id') { p++; return { k: 'typeof', e: unary() } }
      return chain(primary())
    }
    const args = (close) => { const list = []; while (!at(close)) { list.push(expr()); if (at(',')) p++; else break } take(close); return list }
    const chain = (base) => { // a.b?.c[d](e), evaluated left to right so ?. short-circuits the rest of the chain
      const links = []
      for (;;) {
        if (at('.') || at('?.')) {
          const opt = toks[p++].v === '?.'
          if (opt && at('(')) { p++; links.push({ call: args(')'), opt }) }
          else if (opt && at('[')) { p++; links.push({ key: expr(), opt }); take(']') }
          else { if (!toks[p] || toks[p].t !== 'id') fail(); links.push({ name: toks[p++].v, opt }) }
        } else if (at('[')) { p++; links.push({ key: expr() }); take(']') }
        else if (at('(')) { p++; links.push({ call: args(')') }) }
        else return links.length ? { k: 'chain', base, links } : base
      }
    }
    const primary = () => {
      const tok = toks[p++]
      if (!tok) fail()
      if (tok.t === 'num' || tok.t === 'str') return { k: 'lit', v: tok.v }
      if (tok.t === 'id') {
        if (tok.v === 'true' || tok.v === 'false') return { k: 'lit', v: tok.v === 'true' }
        if (tok.v === 'null' || tok.v === 'undefined') return { k: 'lit', v: tok.v === 'null' ? null : undefined }
        if (at('=>')) { p++; return { k: 'fn', params: [tok.v], body: expr() } }
        return { k: 'id', v: tok.v }
      }
      if (tok.v === '(') {
        const start = p, params = []
        while (toks[p] && toks[p].t === 'id') { params.push(toks[p++].v); if (at(',')) p++; else break }
        if (at(')') && toks[p + 1] && toks[p + 1].t === 'op' && toks[p + 1].v === '=>') { p += 2; return { k: 'fn', params, body: expr() } }
        p = start
        const e = expr(); take(')'); return e
      }
      if (tok.v === '[') return { k: 'arr', items: args(']') }
      return fail()
    }
    const tree = expr()
    if (p < toks.length) fail()
    return tree
  }
  const read = (o, key) => { // own data only: no prototype, no getter chains
    const k = String(key)
    if (o == null || BLOCKED.includes(k)) fail()
    if (typeof o === 'string') return k === 'length' || /^\d+$/.test(k) ? o[k] : undefined
    return (typeof o === 'object' || typeof o === 'function') && own(o, k) ? o[k] : undefined
  }
  const method = (o, name) => {
    const list = Array.isArray(o) ? METHODS.array : typeof o === 'string' ? METHODS.string : []
    return list.includes(name) ? (Array.isArray(o) ? Array.prototype : String.prototype)[name] : undefined
  }
  const run = (n, scope) => {
    switch (n.k) {
      case 'lit': return n.v
      case 'id': return n.v in scope ? scope[n.v] : own(GLOBALS, n.v) ? GLOBALS[n.v] : fail()
      case 'arr': return n.items.map((e) => run(e, scope))
      case 'not': return !run(n.e, scope)
      case 'sign': return n.op === '-' ? -run(n.e, scope) : +run(n.e, scope)
      case 'typeof': return typeof run(n.e, scope)
      case 'cond': return run(n.test, scope) ? run(n.a, scope) : run(n.b, scope)
      case 'fn': return (...a) => run(n.body, Object.assign(Object.create(scope), Object.fromEntries(n.params.map((k, i) => [k, a[i]]))))
      case 'bin': {
        const l = run(n.l, scope)
        if (n.op === '&&') return l && run(n.r, scope)
        if (n.op === '||') return l || run(n.r, scope)
        if (n.op === '??') return l ?? run(n.r, scope)
        const r = run(n.r, scope)
        switch (n.op) {
          case '===': return l === r; case '!==': return l !== r; case '==': return l == r; case '!=': return l != r
          case '<': return l < r; case '>': return l > r; case '<=': return l <= r; case '>=': return l >= r
          case '+': return l + r; case '-': return l - r; case '*': return l * r; case '/': return l / r; case '%': return l % r
          case 'in': return r != null && typeof r === 'object' ? own(r, String(l)) : fail()
        }
        return fail()
      }
      case 'chain': {
        let v = run(n.base, scope), self, name
        for (const link of n.links) {
          if (link.opt && v == null) return undefined
          if (link.call) {
            const f = name === undefined ? v : method(self, name) || (own(self, name) ? v : undefined)
            if (typeof f !== 'function') fail()
            v = f.apply(self, link.call.map((a) => run(a, scope)))
            self = name = undefined
          } else {
            self = v
            name = link.name !== undefined ? link.name : String(run(link.key, scope))
            v = read(v, name)
          }
        }
        return v
      }
    }
    return fail()
  }
  try { return !!run(parse(tokenize(String(expr))), Object.assign(Object.create(null), { context })) } catch { return false }
}

export function createActionForm({ schema, fetchOptions }) {
  const steps = { ...schema.steps }, blocks = { ...schema.blocks }
  const values = {}, defaults = {}, revealed = new Set(), listeners = new Set(), cache = new Map(), loaded = {}
  const children = (key) => steps[key] || []
  for (const k in blocks) { // a few choice blocks carry their static options under children
    const b = blocks[k]
    if (!(b.options || []).length && Array.isArray(b.children) && b.children.length && ['dropdown', 'multiselect', 'boolean'].includes(b.type)) blocks[k] = { ...b, options: b.children }
  }
  // "input groups" with no children in the schema: its fields come from the connection (children(key) below).
  const keyedGroups = new Set(Object.keys(blocks).filter((k) => blocks[k].type === 'input groups' && !children(k).length))
  const hasValue = (v) => !(v == null || v === '' || (Array.isArray(v) ? !v.length : typeof v === 'object' && !Object.keys(v).length))
  const optionValue = (o) => (o && typeof o === 'object' ? (o.value !== undefined ? o.value : o.key) : o)
  const pathOf = (key) => blocks[key]?.path || key.split('.') // a keyed child's own key may contain dots: its path is explicit
  const setPath = (obj, key, value) => {
    const parts = [...pathOf(key)], last = parts.pop()
    parts.reduce((o, k) => (o[k] = o[k] || {}), obj)[last] = value
  }
  const isKeyedGroup = (key) => keyedGroups.has(key)
  const isGroup = (key) => blocks[key]?.type === 'input groups' && !isKeyedGroup(key)
  const isPicker = (key) => {
    const b = blocks[key]
    if (!b || (Array.isArray(b.options) && b.options.length)) return false
    return ['dropdown', 'multiselect'].includes(b.type) || !!(b.enableSearchApi || b.willDynamicFetchOptions)
  }
  const applyDefault = (key) => { // a choice default may be the whole { label, value } option; a number's may be a numeric string
    const b = blocks[key]
    if (b.defaultValue == null || b.type === 'help') return
    values[key] = defaults[key] = b.type === 'multiselect' && Array.isArray(b.defaultValue) ? b.defaultValue.map(optionValue)
      : ['dropdown', 'boolean'].includes(b.type) ? optionValue(b.defaultValue)
      : b.type === 'number' && b.defaultValue !== '' && !isNaN(Number(b.defaultValue)) ? Number(b.defaultValue) : b.defaultValue
  }
  Object.keys(blocks).forEach(applyDefault)

  const dependentsOf = (key) => Object.keys(blocks).filter((k) => (blocks[k].dependsOn || []).includes(key))
  const allDependents = (key, acc = new Set()) => {
    for (const k of dependentsOf(key)) if (!acc.has(k)) { acc.add(k); allDependents(k, acc) }
    return acc
  }
  const dropChildren = (group) => { // a keyed group's fields belong to the values they were fetched with
    for (const k of children(group)) { delete blocks[k]; delete values[k] }
    steps[group] = []
    delete loaded[group]
  }

  const nested = (onlyVisible) => {
    const out = {}
    for (const [key, v] of Object.entries(values)) if (hasValue(v) && (!onlyVisible || canShow(key))) setPath(out, key, v) // "More options" fields count: their defaults are sent
    return out
  }
  const conditionHolds = (b) => !b.visibilityCondition || evalCondition(b.visibilityCondition, { inputData: nested(false) })
  const canShow = (key) => {
    const b = blocks[key]
    return !!b && !b.isHidden && (b.dependsOn || []).every((d) => hasValue(values[d])) && conditionHolds(b)
  }
  const earnsPlace = (b) => !!(b && (b.required || b.visibilityCondition || (b.dependsOn || []).length))
  const parentOf = (key) => Object.keys(steps).find((p) => p !== 'root' && steps[p].includes(key))

  function isVisible(key) {
    if (!canShow(key)) return false
    const b = blocks[key]
    if (b.type === 'help' || earnsPlace(b) || revealed.has(key)) return true
    const parent = parentOf(key)
    if (parent && earnsPlace(blocks[parent])) return true // every child of a required or conditional group shows
    if (isGroup(key)) return children(key).some(isVisible)
    return hasValue(values[key]) && values[key] !== defaults[key]
  }

  const notify = () => listeners.forEach((fn) => fn())
  const fetchCached = async (cacheKey, query) => {
    if (!cache.has(cacheKey)) cache.set(cacheKey, fetchOptions(query))
    try { return await cache.get(cacheKey) } catch (error) { cache.delete(cacheKey); throw error }
  }
  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    keys(parent = 'root') { return children(parent).filter(isVisible) },
    optionalKeys(parent = 'root') { return children(parent).filter((k) => canShow(k) && !isVisible(k)) },
    reveal(key) { revealed.add(key); notify() },
    field(key) { return { ...blocks[key], key, visible: isVisible(key), isGroup: isGroup(key), isPicker: isPicker(key), isKeyedGroup: isKeyedGroup(key) } },
    value(key) { return values[key] },
    setValue(key, value) {
      values[key] = value
      for (const k of allDependents(key)) { delete values[k]; if (isKeyedGroup(k)) dropChildren(k) }
      notify()
    },
    // A picker's choices: { options, hasMore, paginate, message }. Pass the page's paginate back for the next page;
    // a new search starts over.
    async options(key, { search = '', paginate } = {}) {
      const b = blocks[key]
      if (Array.isArray(b.options) && b.options.length) return { options: b.options, hasMore: false }
      if (b.type === 'boolean') return { options: [{ label: 'Yes', value: true }, { label: 'No', value: false }], hasMore: false }
      const query = { fieldKey: key, existingFields: nested(false) } // the dependsOn values live here, nested as sent
      if (b.enableSearchApi && search) query.search = search
      if (paginate != null) query.paginate = paginate
      return fetchCached(key + '|' + JSON.stringify(query), query)
    },
    // A keyed group's fields, fetched for the current dependsOn values: [{ key, label, type, required, … }], registered
    // as child blocks at "<group>.<key>" so keys(group), validate() and toInputData() treat them like any field.
    async children(key) {
      if (!isKeyedGroup(key)) return children(key)
      const query = { fieldKey: key, existingFields: nested(false) }
      const cacheKey = key + '|children|' + JSON.stringify(query)
      if (loaded[key] === cacheKey) return children(key)
      const answer = await fetchCached(cacheKey, query)
      dropChildren(key)
      steps[key] = (answer.options || []).map((item) => {
        const childKey = key + '.' + item.key
        blocks[childKey] = { ...item, path: [...pathOf(key), item.key] }
        applyDefault(childKey)
        return childKey
      })
      loaded[key] = cacheKey
      notify()
      return steps[key]
    },
    toInputData() { return nested(true) },
    validate() {
      return Object.keys(blocks).filter((k) => blocks[k].required && !isGroup(k) && isVisible(k) && (isKeyedGroup(k) ? !children(k).length : !hasValue(values[k])))
    }
  }
}
```

END OF PAGE
