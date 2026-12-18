import type { DayEntry, MealSlot, PhotoMeal } from '../types';
import { addPhotoMeal, removePhotoMeal } from './meals';
import { mealFromRepeat } from './repeatMeal';

export function reviseItem(source: PhotoMeal, index: number, grams: number | undefined, slot: MealSlot, remove: boolean) {
  if (!source.items[index]) return;
  const rest = source.items.filter((_, i) => i !== index);
  const split = slot !== source.meal && rest.length > 0;
  const meals: PhotoMeal[] = [];
  if (remove || split) {
    if (rest.length) {
      const remaining = mealFromRepeat({ ...source, items: rest }, rest.map(i => i.grams), source);
      if (!remaining) return;
      meals.push(remaining);
    }
    if (remove) return meals;
  }
  const items = split ? [source.items[index]] : source.items;
  const edited = mealFromRepeat({ ...source, items }, items.map((item, i) => split || i === index ? grams : item.grams),
    { meal: slot, at: source.at, id: split ? source.id + '-' + slot + '-' + index : source.id });
  if (edited) meals.push(edited);
  return edited ? meals : undefined;
}

// Apply the difference to the latest day, retaining imported and manually entered totals.
export function replaceCatalogueMeal(day: DayEntry, source: PhotoMeal, replacements: PhotoMeal[]): Partial<DayEntry> {
  if (!day.photoMeals?.includes(source)) return {};
  let patch = removePhotoMeal(day, source.id);
  for (const meal of replacements) {
    // Moving the first remaining row twice to the same slot can reuse its index.
    let id = meal.id;
    let suffix = 1;
    while (patch.photoMeals?.some(other => other.id === id)) id = meal.id + '-' + suffix++;
    patch = addPhotoMeal({ ...day, ...patch }, { ...meal, id });
  }
  return patch;
}
