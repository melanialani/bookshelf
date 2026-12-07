// Text replacement rules editor (opened from the reader).

import { state } from './state.js';
import {
  h, openModal, dialog, confirmDialog, switchControl, setChildren,
} from './ui.js';
import { icon } from './icons.js';
import {
  newRule, validateRule, compileRules, applyRulesToText, saveRule, deleteRule, RULE_SCOPE_ALL,
} from './replace-rules.js';

const checkbox = (label, checked, onChange) => h('label', { class: 'checkbox' },
  h('input', { type: 'checkbox', checked, onchange: (event) => onChange(event.target.checked) }), label);

// Resolves with the saved rule, or null when cancelled.
function editRule(rule, book) {
  return dialog({
    title: rule.find ? 'Edit rule' : 'New rule',
    className: 'modal-small',
    build: (done) => {
      const draft = { ...rule };
      const error = h('p', { class: 'field-error', hidden: true });
      const preview = h('div', { class: 'rule-preview' });
      const sample = h('input', { class: 'input', type: 'text', placeholder: 'Type sample text to try the rule' });

      const refresh = () => {
        const message = draft.find ? validateRule(draft) : null;
        error.hidden = !message;
        error.textContent = message || '';
        const text = sample.value;
        preview.textContent = text && !message && draft.find
          ? `→ ${applyRulesToText(text, compileRules([{ ...draft, enabled: true, scope: RULE_SCOPE_ALL }], null))}`
          : '';
      };
      const input = (key, placeholder) => {
        const node = h('input', { class: 'input', type: 'text', value: draft[key], placeholder });
        node.addEventListener('input', () => {
          draft[key] = node.value;
          refresh();
        });
        return node;
      };
      const scope = h('select', { class: 'input', onchange: (event) => { draft.scope = event.target.value; } },
        h('option', { value: RULE_SCOPE_ALL, selected: draft.scope === RULE_SCOPE_ALL }, 'All books'),
        h('option', { value: book.id, selected: draft.scope !== RULE_SCOPE_ALL }, `Only “${book.title}”`));
      sample.addEventListener('input', refresh);

      return {
        body: h('div', { class: 'stack' },
          h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Find'), input('find', 'Text or pattern to find')),
          h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Replace with'), input('replace', 'Leave empty to remove the text')),
          h('div', { class: 'checkbox-row' },
            checkbox('Match case', draft.caseSensitive, (value) => { draft.caseSensitive = value; refresh(); }),
            checkbox('Whole word', draft.wholeWord, (value) => { draft.wholeWord = value; refresh(); }),
            checkbox('Regular expression', draft.regex, (value) => { draft.regex = value; refresh(); })),
          h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Apply to'), scope),
          h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Try it'), sample, preview),
          error),
        actions: [
          { label: 'Cancel', onClick: () => done(null) },
          {
            label: 'Save rule',
            variant: 'primary',
            onClick: async () => {
              const message = validateRule(draft);
              if (message) {
                error.hidden = false;
                error.textContent = message;
                return;
              }
              await saveRule(draft);
              done(draft);
            },
          },
        ],
      };
    },
  });
}

export function openReplaceRules(api) {
  const { record } = api.session;
  let changed = false;
  const list = h('div', { class: 'rule-list' });

  const render = () => {
    const rules = (state.settings.replaceRules || []).filter((rule) => rule.scope === RULE_SCOPE_ALL || rule.scope === record.id);
    setChildren(list, rules.length ? rules.map((rule) => h('div', { class: `rule-row ${rule.enabled ? '' : 'disabled'}` },
      switchControl({
        checked: rule.enabled,
        label: 'Rule enabled',
        onChange: async (enabled) => {
          await saveRule({ ...rule, enabled });
          changed = true;
          render();
        },
      }),
      h('div', { class: 'rule-main' },
        h('div', { class: 'rule-text' }, h('code', {}, rule.find), ' → ', rule.replace ? h('code', {}, rule.replace) : h('em', { class: 'muted' }, 'remove')),
        h('div', { class: 'rule-meta' }, [
          rule.scope === RULE_SCOPE_ALL ? 'All books' : 'This book',
          rule.regex ? 'Regex' : null,
          rule.caseSensitive ? 'Match case' : null,
          rule.wholeWord ? 'Whole word' : null,
        ].filter(Boolean).join(' · '))),
      h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': 'Edit rule', title: 'Edit rule',
        onclick: async () => {
          if (await editRule(rule, record)) {
            changed = true;
            render();
          }
        },
      }, icon('edit', 18)),
      h('button', {
        class: 'icon-btn', type: 'button', 'aria-label': 'Delete rule', title: 'Delete rule',
        onclick: async () => {
          const confirmed = await confirmDialog({ title: 'Delete rule', message: `Delete the rule “${rule.find}” → “${rule.replace}”?` });
          if (!confirmed) return;
          await deleteRule(rule.id);
          changed = true;
          render();
        },
      }, icon('trash', 18))))
      : h('p', { class: 'hint empty-list' }, 'No rules yet. Rules fix text while you read, for example typos in a translation or unwanted symbols.'));
  };
  render();

  openModal({
    title: 'Text replacement',
    className: 'modal-wide',
    body: h('div', { class: 'stack' },
      h('p', { class: 'hint' }, 'Rules change the text you see (and search), not the book file. Changing rules can shift highlights in the affected paragraphs.'),
      list),
    actions: [
      {
        label: 'Add rule', icon: 'plus', align: 'start',
        onClick: async () => {
          if (await editRule(newRule(), record)) {
            changed = true;
            render();
          }
        },
      },
      { label: 'Done', variant: 'primary' },
    ],
    onClose: () => {
      if (changed) api.recreate();
    },
  });
}
