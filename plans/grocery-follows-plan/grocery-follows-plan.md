# F55: the grocery list follows the plan

**Goal.** Generating the grocery list also lowers and takes off what the plan no longer needs, and two
weeks that need the same ingredient both end up on the list. No schema change.

Settled by the owner (2026-12-31): it acts at the next Generate; it lowers amounts too; it keeps what
any planned meal from this week on needs; it takes lines off at once and names them; a line whose
amount the user set and that nothing needs stays, and the app says so.

## The rule

A line does not know which week it was made for. So these two states look the same, with 200 g needed
in week 1 and in week 2 and 200 g on the list: "week 1 was generated" (generating week 2 must add
200 g) and "week 2 was generated" (generating it again must add nothing). No rule that adds only the
generated week's need can get both right. This one does not have to tell them apart:

For each ingredient, when week W is generated:

- **Needed** = the meals of W, plus the meals before W from today on. The list is raised until it
  covers this.
- **Kept** = the meals of W, plus every meal from the start of this week on, however far ahead. The
  list is lowered until it covers no more than this.
- Between the two, nothing is touched.

"This week" is the seven days holding today that start on W's weekday; "today" is the server's date.
Pantry stock and the user's own lines are subtracted once from each sum, never once per week. The list
is raised first (as before: the default Product, or the ingredient line), then lowered.

In plain words: the list always covers every meal still ahead up to the end of the week you generated,
and never takes off what a later planned meal needs.

| Case (200 g a week, no stock) | List before | Generate | List after |
|---|---|---|---|
| Only week 1 asked for | 0 | week 1 | 200; week 2 is not added |
| Then week 2 | 200 | week 2 | 400 |
| Week 2 first | 0 | week 2 | 400: week 1 comes before it (guess 1) |
| Then week 1, or either one again | 400 | any | 400 |
| Week 2's meal cleared | 400 | week 1 or 2 | 200 |
| Both generated, then a meal added to week 1 | 400 | week 1 | 400, though 600 is needed until week 2 is generated (guess 2) |
| The same | 400 | week 2 | 600 |
| Both cleared | 200 or 400 | any | line taken off |
| Week 1's meal cleared, week 2 never asked for | 200 | week 1 | 200 (guess 2) |
| This week's meal was yesterday, next week generated | 0 | next week | 200 (guess 3) |
| Last week's meal, line never bought | 200 | this week, no need | line taken off |
| A past week generated | 0 | past week | 200: a past week counts only itself |
| Leftover meals; an amount "to taste" | any | any | count as nothing, as before |
| Product of 1000 g | 0 | 1, then 2 | 1 container, then still 1 |
| Product of 150 g, 4 on the list, need falls to 200 | 4 | any | 2: only whole containers come off |
| 100 g in the pantry, both weeks | 0 | 1, then 2 | 100, then 300 |
| The user set 300 g, nothing needs it | 300 | any | 300, named as not needed |
| The user set 100 g, 200 needed | 100 | any | 100, named as too little (as before) |
| Checked off | any | any | never lowered or taken off; put back if short (as before) |
| A planned amount that does not convert | 500 | any | 500 stays, and the reason is shown |
| Product with no ingredient any more | any | any | stays |

### Where it must guess, and which way

1. **An earlier week that was never generated is added too** when a later week is. The other choice is
   the bug above. It can add groceries nobody asked for, in plain sight; it never misses any. The
   notice's first line gives the dates it counted.
2. **A later week's need is kept, not remembered as asked for.** So a line may outlive its week when
   another planned week needs the ingredient. And when both weeks were generated and a meal is added to
   this week, generating only this week finds 400 g, enough for this week's 400, and adds nothing; the
   600 is reached when next week is generated. The notice gives the dates it looked at.
3. **Meals already past count only in the week that is generated**, not when a later week is. Counting
   them would put this week's eaten meals back on the list each time next week is planned. Every meal
   still ahead is covered.
4. **A line checked off and put back by a Generate** counts as the app's own from then on (as before),
   so a later one may lower it.
5. **Groceries bought without the pantry knowing come back** (held for the owner; built: they come back).
   After "Check off only", or after deleting a line by hand because it is in the house, nothing records
   the purchase. Generating the same week again always put them back; now a later week does too, for
   this week's meals still ahead. A deleted line leaves no trace at all. A checked line does, but not
   when it was checked. Counting it as bought for the days still ahead would be right in the first case
   below and hide a needed grocery in the second, and the stored rows are the same:
   - flour checked off yesterday for tomorrow's meal, next week generated: nothing to buy for tomorrow;
   - flour checked off and eaten a month ago, this week never generated, next week generated: tomorrow's
     flour is needed, and would silently be left out.

   So no rule without a schema change is safe. Options: (a) they come back, visible and quick to check
   off (built); (b) a checked line counts as bought for the days still ahead, with the risk above.
   Stocking the bought Product, rather than "Check off only", avoids it today.

### Several lines for one ingredient

The ingredient's own line is lowered first, then its Products from the least to the most preferred
(last stocked, then newest). The line that a shortfall would raise goes last, so the two never undo each
other. A Product line loses whole containers only, and only while the rest still covers what is kept.

### A second run changes nothing

Raising stops at the first amount that covers *needed*; lowering stops at the last amount that covers
*kept*, which is never less. An amount short by less than 1/20000 of a container counts as covered
(unit factors do not match exactly: 4 quarts are 0.002 mL more than a gallon).

## The notice

- Only a page that sends `take_off=true` has lines lowered or taken off. A page loaded before this
  feature could not show it, so for that page Generate only adds. A new page on an older backend fills
  in the missing fields (`groceryAPI.generateGroceryList`).
- Lines taken off are named with their amounts, lowered ones with both. A list of more than 8 folds
  behind its count (`NoticeList.tsx`). When meals before the generated week were counted, it says so.
- The notice takes the focus after Generate, once, which reads it out; Dismiss gives it to the heading.

## Never lost

- Only an unchecked `generated` line is ever lowered or deleted, by a write that repeats that condition.
- Generate, add, edit, check-off and delete each take SQLite's write lock before they read, so two
  devices run one after the other. An edit or check-off that comes first makes the line the user's (or
  checked) and Generate leaves it; one that comes second finds the line gone and answers 404, and the
  tab says which item it was.
- SQLite gives a deleted line's number to the next new line, and a phone may still show the old line:
  its check-off or delayed delete would hit the new one. `services/line_ids.py` counts upward in memory
  from the highest number the process has read or given. After a restart it starts from the table again.

- A lock still held after 5 seconds answers 503, "The app is busy saving another change. Please try
  again.", on every route (`app.py`); nothing was saved.

## Files

- `backend/services/grocery_generation.py`: the rule (pure). `backend/routers/grocery_items.py`: loads
  every kept meal and the ingredient of every line; the lock; the writes.
- `backend/models/grocery_list_item.py`: the result gains `lowered` (line and `previousQty`), `removed`
  (whole lines, so they can be named), `notNeeded`, `coversFrom` and `coversTo`.
- `frontend/components/Groceries/_Groceries.tsx`: the notice. "Nothing to buy" only over an empty list,
  otherwise "Nothing more to add".

`notNeeded` names every unchecked line of the user's whose ingredient no kept meal uses. A line typed in
by hand and one whose generated amount was changed are both `manual`, so both are named; the wording fits
both. A Product without an ingredient is not named.

## Tests

Pytest for each row above; `test_grocery_follows_plan.py` also runs random weeks, recipes, edits,
check-offs and generates against an independent model, and two devices at once on a real file. Vitest
for the notice; a Playwright spec for the whole path.
