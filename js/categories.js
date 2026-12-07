// Category actions and pickers shared by the library, book details, and import.

import { state, uid, FAVORITES_ID } from './state.js';
import {
  h, pickFromList, promptDialog, confirmDialog,
} from './ui.js';
import { formatNumber } from './format.js';
import { SHELF_TONES, colorForName } from './colors.js';

export const NO_CATEGORY = '__none';
const NEW_CATEGORY = '__new';

export const categoryIcon = (id) => (id === FAVORITES_ID ? 'star' : 'tag');

/** Accent color of a category. Based on the id, so renaming keeps the color. */
export function categoryTone(id) {
  if (id === FAVORITES_ID) return SHELF_TONES.fav;
  if (!id || id === NO_CATEGORY) return SHELF_TONES.noCategory;
  return colorForName(id);
}

export async function createCategory() {
  const name = await promptDialog({ title: 'New category', label: 'Category name', confirmLabel: 'Create' });
  if (!name) return null;
  const category = { id: uid(), name, builtin: false, createdAt: Date.now() };
  await state.saveCategory(category);
  return category.id;
}

export async function renameCategory(category) {
  const name = await promptDialog({ title: 'Rename category', label: 'Category name', value: category.name });
  if (name) await state.saveCategory({ ...category, name });
}

// Resolves true when the category was deleted.
export async function deleteCategory(category) {
  const count = [...state.books.values()].filter((book) => book.categoryId === category.id).length;
  const confirmed = await confirmDialog({
    title: 'Delete category',
    message: `Delete “${category.name}”? Its ${formatNumber(count)} books stay in the library with no category.`,
  });
  if (confirmed) await state.deleteCategory(category.id);
  return confirmed;
}

// Searchable picker. Resolves with a category id, null for "No category", or undefined when cancelled.
export async function chooseCategory(title) {
  const items = [
    ...state.sortedCategories().map((category) => ({ value: category.id, label: category.name, icon: categoryIcon(category.id) })),
    { value: NO_CATEGORY, label: 'No category', icon: 'inbox' },
    { value: NEW_CATEGORY, label: 'New category…', icon: 'plus', className: 'picker-item-accent' },
  ];
  let value = await pickFromList({ title, items, placeholder: 'Search categories…' });
  if (value === NEW_CATEGORY) value = await createCategory();
  if (!value) return undefined;
  return value === NO_CATEGORY ? null : value;
}

// <select> with all categories plus "+ New category…". onChange receives the id (or null).
// `extraOptions` ([{ value, label }]) go on top, for choices that aren't a single category.
export function categorySelect({ value = null, extraOptions = [], onChange }) {
  const select = h('select', { class: 'input' });
  const fill = (selected) => {
    select.replaceChildren(
      ...extraOptions.map((option) => h('option', { value: option.value }, option.label)),
      h('option', { value: '' }, 'No category'),
      ...state.sortedCategories().map((category) => h('option', { value: category.id, selected: category.id === selected }, category.name)),
      h('option', { value: NEW_CATEGORY }, '+ New category…'),
    );
    select.value = selected || '';
  };
  let current = value;
  fill(current);
  select.addEventListener('change', async () => {
    let next = select.value || null;
    if (next === NEW_CATEGORY) {
      next = await createCategory();
      if (!next) {
        select.value = current || '';
        return;
      }
      fill(next);
    }
    current = next;
    onChange?.(next);
  });
  return select;
}
