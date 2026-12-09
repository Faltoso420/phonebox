// Container query units (cqw, cqh, cqi, cqb, cqmin, cqmax) for engines without them: Safari before 16, so the iOS app
// on iOS 15, and Android WebViews before Chromium 105. Those engines drop every declaration that uses the units, so
// text and icons keep fixed sizes instead of following the widget. This copies just those declarations into a <style>
// after each sheet, with each unit read from a custom property that the nearest query container sets from its size.
//
// @container rules are dropped by those engines whole, so the panel's responsive tweaks (a clock hides its date in a
// short widget, media hides its progress line…) never applied there. They are emulated the same way: each condition
// becomes a class on the container, toggled from the same ResizeObserver, and its rules are re-emitted scoped under
// that class (`.pb-cq-N .w-clock .date`), which keeps their cascade position because the extra class outweighs the
// base rule's specificity.
(function () {
  'use strict';
  // ?cq=force runs the emulation on an engine that has the units, so the two renderings can be compared side by side
  const FORCE = /[?&]cq=force\b/.test(location.search);
  if (!FORCE && (!window.CSS || !CSS.supports || CSS.supports('width', '1cqw') || !window.ResizeObserver)) return;

  const UNIT = /(-?\d*\.?\d+)cq(w|h|i|b|min|max)\b/g;
  const HAS_UNIT = /\dcq(w|h|i|b|min|max)\b/;
  const AXIS = { w: 'w', i: 'w', h: 'h', b: 'h', min: 'min', max: 'max' };
  // appearance.js multiplies the font sizes in the panel's sheets by the widget's font scale, except on these
  const UNSCALED = /^(?:html|body|:root)(?:[\s,{[]|$)/i;
  // outside every query container the units are relative to the viewport
  const ROOT = ':root{--pb-cqw:1vw;--pb-cqh:1vh;--pb-cqmin:1vmin;--pb-cqmax:1vmax}';

  /** `value` split at `sep` where it isn't inside parentheses. */
  function splitTop(value, sep) {
    const parts = [];
    let depth = 0, start = 0;
    for (let i = 0; i < value.length; i++) {
      const c = value[i];
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === sep && !depth) { parts.push(value.slice(start, i)); start = i + 1; }
    }
    return parts.concat(value.slice(start));
  }

  function scaleFont(prop, value) {
    if (prop === 'font-size') return 'calc((' + value + ') * var(--widget-font-scale, 1))';
    if (prop !== 'font') return value;
    // in the shorthand the size is the part with the units, before any /line-height
    const parts = splitTop(value, ' ');
    const i = parts.findIndex((p) => p.includes('--pb-cq'));
    const sizeAndLine = splitTop(parts[i], '/');
    sizeAndLine[0] = 'calc((' + sizeAndLine[0] + ') * var(--widget-font-scale, 1))';
    parts[i] = sizeAndLine.join('/');
    return parts.join(' ');
  }

  /** A sheet's declarations that use the units, rewritten, and the query containers it declares. */
  function parse(css) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const containers = [];
    const queries = [];
    let pos = 0;

    function skip() {
      for (let depth = 1; depth && pos < css.length; pos++) {
        if (css[pos] === '{') depth++;
        else if (css[pos] === '}') depth--;
      }
    }

    function rule(selector, body, keepAll) {
      const decls = [];
      for (const decl of body.split(';')) {
        const colon = decl.indexOf(':');
        if (colon === -1) continue;
        const prop = decl.slice(0, colon).trim();
        let value = decl.slice(colon + 1).trim();
        if (prop === 'container-type' || prop === 'container') {
          const type = prop === 'container' ? value.split('/')[1] || '' : value;
          if (/size/.test(type)) containers.push({ selector, inline: /inline-size/.test(type) });
        }
        if (!HAS_UNIT.test(value)) {
          if (keepAll) decls.push(prop + ':' + value);
          continue;
        }
        value = value.replace(UNIT, (m, n, unit) => 'calc(' + n + ' * var(--pb-cq' + AXIS[unit] + '))');
        if (!UNSCALED.test(selector) && !value.includes('--widget-font-scale')) value = scaleFont(prop, value);
        decls.push(prop + ':' + value);
      }
      return decls.length ? selector + '{' + decls.join(';') + '}' : '';
    }

    // keepAll: inside `@supports (… 1cqh)`, which such an engine skipped whole
    function block(keepAll) {
      let out = '';
      while (pos < css.length) {
        const open = css.indexOf('{', pos), close = css.indexOf('}', pos);
        if (close !== -1 && (open === -1 || close < open)) { pos = close + 1; return out; }
        if (open === -1) { pos = css.length; return out; }
        const prelude = css.slice(pos, open).replace(/^[\s\S]*;/, '').trim();
        pos = open + 1;
        if (/^@media\b/i.test(prelude)) {
          const inner = block(keepAll);
          if (inner) out += prelude + '{' + inner + '}';
        } else if (/^@container\b/i.test(prelude)) {
          // kept as raw rules: the caller scopes them under a class after rewriting their declarations with `rule`
          const inner = block(keepAll);
          if (inner) queries.push({ cond: prelude.slice('@container'.length).trim(), css: inner });
        } else if (/^@supports\b/i.test(prelude) && HAS_UNIT.test(prelude) && !/^@supports\s+not\b/i.test(prelude)) {
          out += block(true);
        } else if (prelude[0] === '@') {
          skip(); // @keyframes, @font-face, and the fallbacks in `@supports not (… 1cqh)`
        } else {
          const end = css.indexOf('}', pos);
          out += rule(prelude, css.slice(pos, end), keepAll);
          pos = end + 1;
        }
      }
      return out;
    }

    return { rules: block(false), containers, queries };
  }

  // ---- @container emulation ------------------------------------------------------------------------------------
  // Conditions the panel uses: (max|min-height|width: Npx), (max|min-aspect-ratio: N/M), joined by `and`. Anything
  // else is left alone (its rules stay as dropped as they are today), so an unsupported query never misapplies.
  const COND = /^\(\s*(min|max)-(width|height|aspect-ratio)\s*:\s*([\d.]+)(?:\s*\/\s*([\d.]+))?\s*(px)?\s*\)$/i;

  function compileQuery(cond) {
    const parts = cond.split(/\s+and\s+/i).map((p) => {
      const m = COND.exec(p.trim());
      if (!m) return null;
      const [, dir, prop, value, ratioDen, px] = m;
      const n = parseFloat(value);
      if (!isFinite(n) || (px ? false : prop !== 'aspect-ratio')) return null;
      return { dir, prop, n, d: ratioDen ? parseFloat(ratioDen) : 1 };
    });
    if (!parts.length || parts.some((p) => !p)) return null;
    return (rect) => parts.every((p) => {
      if (p.prop === 'aspect-ratio') {
        if (!rect.height) return false;
        const ratio = rect.width / rect.height, want = p.n / p.d;
        return p.dir === 'min' ? ratio >= want - 0.001 : ratio <= want + 0.001;
      }
      const size = p.prop === 'width' ? rect.width : rect.height;
      return p.dir === 'min' ? size >= p.n - 0.001 : size <= p.n + 0.001;
    });
  }

  /** `.cls SEL` for every selector in `css`; a rule whose selector is the container itself stays unmatched, as in CSS. */
  function scoped(css, cls) {
    return css.replace(/([^{}]+)\{([^{}]*)\}/g, (m, selector, body) =>
      splitTop(selector, ',').map((s) => s.trim()).filter(Boolean)
        .map((s) => '.' + cls + ' ' + s).join(',') + '{' + body + '}');
  }

  function hash(text) {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // A container's children and pseudo-elements take the units from its size, so its own declarations keep those of
  // the container above. Its size goes in --pb-cw0/--pb-ch0 or --pb-cw1/--pb-ch1 by the parity of its depth among
  // containers: a container right inside another must not hide the outer size it reads with its own.
  function insideRule(depth, inline) {
    const sel = '[data-pb-cq="' + depth + (inline ? 'i' : 's') + '"]';
    const w = 'var(--pb-cw' + depth + ')';
    // an inline-size container only answers for widths; heights still come from the container above
    const h = inline ? 'var(--pb-cqh)' : 'var(--pb-ch' + depth + ')';
    return sel + ' > *,' + sel + '::before,' + sel + '::after{--pb-cqw:' + w + ';' + (inline ? '' : '--pb-cqh:' + h + ';')
      + '--pb-cqmin:min(' + w + ',' + h + ');--pb-cqmax:max(' + w + ',' + h + ')}';
  }
  const INSIDE = insideRule(0, false) + insideRule(0, true) + insideRule(1, false) + insideRule(1, true);

  // style.css keeps fallbacks for engines without the units in `@supports not (height: 1cqh)`; with the units filled
  // in they would override the real sizes
  function dropFallbacks(sheet) {
    for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
      const rule = sheet.cssRules[i];
      if (rule.type !== CSSRule.SUPPORTS_RULE) continue;
      const prelude = rule.cssText.slice(0, rule.cssText.indexOf('{'));
      if (/^@supports\s+not\b/i.test(prelude) && HAS_UNIT.test(prelude)) sheet.deleteRule(i);
    }
  }

  // Old Android WebViews: change sheets by text, never through the CSSOM of a <link> sheet (see start)
  const CHANGE_BY_TEXT = /Android/.test(navigator.userAgent) && /Chrome\/\d+/.test(navigator.userAgent);
  const FALLBACK = /@supports\s+not\b[^{]*\dcq(w|h|i|b|min|max)\b/i;

  /** `css` without its top-level `@supports not (… 1cqh)` blocks; urls keep resolving (same folder as the page). */
  function withoutFallbacks(css) {
    let out = '', pos = 0;
    const re = /@supports\s+not\b[^{]*\{/gi;
    let m;
    while ((m = re.exec(css))) {
      if (!HAS_UNIT.test(m[0])) continue;
      out += css.slice(pos, m.index);
      let depth = 1, i = re.lastIndex;
      for (; depth && i < css.length; i++) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}') depth--;
      }
      pos = re.lastIndex = i;
    }
    return out + css.slice(pos);
  }

  function watchContainers(containers, queries) {
    const selector = containers.map((c) => c.selector).join(',');
    const above = (el) => el.parentElement && el.parentElement.closest(selector);
    const sizes = new Map();
    const watched = new WeakSet();
    let frame = 0;
    // Sizes are written on the next frame: writing inside the callback can resize what the observer watches and
    // raise "ResizeObserver loop completed with undelivered notifications".
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) sizes.set(entry.target, entry.contentRect);
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        sizes.forEach((rect, el) => {
          const depth = (el.getAttribute('data-pb-cq') || '0')[0];
          el.style.setProperty('--pb-cw' + depth, rect.width / 100 + 'px');
          el.style.setProperty('--pb-ch' + depth, rect.height / 100 + 'px');
          // the emulated @container conditions: one class per query, toggled only when it changes
          for (const q of queries) el.classList.toggle(q.cls, q.test(rect));
        });
        sizes.clear();
      });
    });
    const observe = (el) => {
      if (watched.has(el)) return;
      watched.add(el);
      let depth = 0, inline = false;
      for (let a = above(el); a; a = above(a)) depth++;
      for (const c of containers) if (el.matches(c.selector)) inline = c.inline; // the last match wins, as in the cascade
      el.setAttribute('data-pb-cq', (depth % 2) + (inline ? 'i' : 's'));
      // moved to the other parity: the old size would hide the outer one
      el.style.removeProperty('--pb-cw' + (1 - depth % 2));
      el.style.removeProperty('--pb-ch' + (1 - depth % 2));
      observer.observe(el);
    };
    const unobserve = (el) => { watched.delete(el); observer.unobserve(el); sizes.delete(el); };
    // no longer a container (a key that lost its icon size): its children take the units from the container above again
    const release = (el) => {
      unobserve(el);
      el.removeAttribute('data-pb-cq');
      for (const p of ['--pb-cw0', '--pb-ch0', '--pb-cw1', '--pb-ch1']) el.style.removeProperty(p);
      for (const q of queries) el.classList.remove(q.cls);
    };
    const each = (node, fn) => {
      if (node.nodeType !== 1) return;
      if (node.matches(selector)) fn(node);
      node.querySelectorAll(selector).forEach(fn);
    };
    each(document.documentElement, observe);
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes') {
          if (r.target.matches(selector)) observe(r.target);
          else if (watched.has(r.target)) release(r.target);
          continue;
        }
        r.removedNodes.forEach((node) => each(node, unobserve));
        r.addedNodes.forEach((node) => each(node, observe));
      }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  async function start() {
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
    const sheets = await Promise.all(links.map((link) => fetch(link.href).then((r) => {
      if (!r.ok) throw new Error(r.status + ' ' + link.href);
      return r.text();
    })));
    const parsed = sheets.map(parse);
    const containers = parsed.flatMap((p) => p.containers);
    if (!containers.length) return;

    // one class per condition; a rule for a container that is no longer there is dropped by the class coming off
    const byCond = new Map();
    for (const p of parsed) for (const q of p.queries) {
      const test = compileQuery(q.cond);
      if (!test) continue;
      const known = byCond.get(q.cond);
      if (known) { known.css += q.css; continue; }
      byCond.set(q.cond, { css: q.css, test, cls: 'pb-cq-' + hash(q.cond) });
    }
    const queries = [...byCond.values()];

    links.forEach((link, i) => {
      const text = (i === 0 ? ROOT + INSIDE : '') + parsed[i].rules;
      if (!text) return;
      const style = document.createElement('style');
      style.setAttribute('data-cq-units', '');
      style.textContent = text;
      if (CHANGE_BY_TEXT && FALLBACK.test(sheets[i])) {
        // Chromium 86 on x86 Android 5 crashes its renderer a few seconds after a rule of an active <link> sheet is
        // deleted, so the sheet is replaced by a copy without the fallbacks instead of being edited in place.
        const copy = document.createElement('style');
        copy.setAttribute('data-cq-copy', link.getAttribute('href') || '');
        copy.textContent = withoutFallbacks(sheets[i]);
        link.after(copy, style);
        link.media = 'not all';
        return;
      }
      link.after(style);
      if (link.sheet) dropFallbacks(link.sheet);
    });
    if (queries.length) {
      const emulated = document.createElement('style');
      emulated.setAttribute('data-cq-queries', '');
      emulated.textContent = queries.map((q) => scoped(q.css, q.cls)).join('');
      document.head.append(emulated);
    }
    watchContainers(containers, queries);
  }

  start().catch((e) => console.warn('[cq-units] container units not filled in:', e));
})();
