// Text replacement rules (find → replace) applied to book text before display
// and in search. Pure engine + small state helpers.

import { state, uid } from './state.js';

export const RULE_SCOPE_ALL = 'all';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function newRule(bookId = null) {
  return {
    id: uid(),
    find: '',
    replace: '',
    regex: false,
    caseSensitive: false,
    wholeWord: false,
    scope: bookId || RULE_SCOPE_ALL,
    enabled: true,
  };
}

function buildRegex(rule) {
  let source = rule.regex ? rule.find : escapeRegex(rule.find);
  if (rule.wholeWord) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
  return new RegExp(source, `gu${rule.caseSensitive ? '' : 'i'}`);
}

// Returns an error message, or null when the rule is valid.
export function validateRule(rule) {
  if (!rule.find) return 'Enter the text to find.';
  let regex;
  try {
    regex = buildRegex(rule);
  } catch (error) {
    return `Invalid pattern: ${error.message}`;
  }
  if (regex.test('')) return 'The pattern matches empty text. Make it more specific.';
  return null;
}

export const ruleApplies = (rule, bookId) => rule.enabled && (rule.scope === RULE_SCOPE_ALL || rule.scope === bookId);

// Compiles the rules that apply to a book. Invalid rules are skipped.
export function compileRules(rules, bookId) {
  return (rules || [])
    .filter((rule) => ruleApplies(rule, bookId) && !validateRule(rule))
    .map((rule) => ({
      regex: buildRegex(rule),
      // Plain-text replacements are literal, so "$" must not start a group reference.
      replace: rule.regex ? rule.replace : rule.replace.replace(/\$/g, '$$$$'),
    }));
}

export function applyRulesToText(text, compiled) {
  return compiled.reduce((result, rule) => result.replace(rule.regex, rule.replace), text);
}

// Replaces text inside a document (text nodes only, never markup). Returns the number of changed nodes.
export function applyRulesToDocument(doc, compiled) {
  if (!compiled.length || !doc?.body) return 0;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.parentElement?.closest('script, style') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  let changed = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const updated = applyRulesToText(node.nodeValue, compiled);
    if (updated !== node.nodeValue) {
      node.nodeValue = updated;
      changed += 1;
    }
  }
  return changed;
}

// ---------- State ----------

export async function saveRule(rule) {
  const error = validateRule(rule);
  if (error) throw new Error(error);
  const rules = state.settings.replaceRules || [];
  const exists = rules.some((item) => item.id === rule.id);
  await state.setSettings({ replaceRules: exists ? rules.map((item) => (item.id === rule.id ? rule : item)) : [...rules, rule] });
}

export async function deleteRule(id) {
  await state.setSettings({ replaceRules: (state.settings.replaceRules || []).filter((rule) => rule.id !== id) });
}
