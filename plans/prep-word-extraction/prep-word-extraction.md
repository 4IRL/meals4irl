# F53: prep words out of the ingredient name

**Goal.** `freshly ground pepper` is pepper, freshly ground: prep moves to the line's prep note, so the catalog match works.
`ground beef` stays ground beef, and `cooked rice` stays cooked rice. No word is dropped, no draft field changes.

## How it works

- `backend/services/prep_words.py` (new, pure): the vocabulary, `split_leading_prep` for what stands before the name and
  `is_prep_part` for a comma part. The section places the vocabulary in `recipe_draft.py`; a file of its own keeps
  that 1,400-line module from growing and merges cleanly with F51.
- **The rule it is built to:** a line that was flagged must never save silently with a wrong amount or Ingredient. When
  unsure, nothing is split and the line stays flagged. Ambiguous words name the few foods they are prep of (`_ONLY_OF`).
- **The catalog goes first, before and after the name:** `diced tomatoes` as a name, `olives [pitted]` as a row. Of the rows that fit,
  the one that takes up most of the prep wins; two alike are flagged.
- Steps still find a line by its name as written, so `0.25 tsp pepper` beside a cayenne line stays a question, as decided in
  F23 (dd-261214-096).

## Measured

`backend/tests/prep_word_samples.py` holds invented lines with the right answer.

| Set | On `main` | First try | Now |
|---|---|---|---|
| 166 lines, written before the parser changed, tuned on | 73 | | 166 |
| 113 lines, written after it | 55 | 107 | 109 |
| 94 lines that must stay flagged or keep their amount, written after the first review | | 27 | 92 |

The first review failed the first version: counted extras and cooked food matched silently. The rule above came from it, and 24 answers in the
first two sets changed with it, so the *Now* column of those is by the new answers and the others by the old. The misses are `KNOWN_MISSES`;
each keeps its words and none matches a wrong Ingredient.

**Every line of the three sets, against `main`,** with a catalog of the plainer foods each line contains: 121 lines were flagged and now match,
4 matched and are now flagged (`tuna, oil-packed`; `lamb, minced`; `parsley, chopped plus 1 tsp`; `chicken, cooked and shredded`), and no amount
or unit changed. The new matches, each read by hand and right:

1/4 tsp freshly ground pepper; 1 tsp freshly ground black pepper; 1/2 tsp fresh ground pepper; 1/2 tsp coarsely ground
black pepper; 1/8 tsp freshly grated nutmeg; 2 tbsp freshly squeezed lemon juice; 1/2 cup fresh-squeezed orange juice;
2 tbsp chopped fresh parsley; 1/4 cup finely chopped fresh cilantro; 1 cup chopped onion; 1 cup finely chopped onion;
2 cups roughly chopped kale; 1 cup diced celery; 1 cup very thinly sliced red onion; 2 cups sliced mushrooms; 1 tbsp
minced garlic; 2 tsp minced fresh ginger; 1 cup grated Parmesan; 2 cups shredded mozzarella; 2 cups shredded cooked
chicken; 1/2 cup melted butter; 4 tbsp softened butter; 1/2 cup cold butter; 1/2 cup cold unsalted butter; 1 cup cold
water; 1 cup ice-cold water; 1 cup warm milk; 2 cups boiling water; 1 cup hot water; 2 cups hot chicken broth; 1 cup
lukewarm water; 4 tbsp room temperature butter; 1 cup room-temperature cream cheese; 1 cup packed brown sugar; 1/2 cup
firmly packed light brown sugar; 2 cups sifted powdered sugar; 1 beaten egg; 2 lightly beaten eggs; 1 lb peeled
shrimp; 1 lb peeled and deveined shrimp; 2 lb peeled & cubed potatoes; 1 cup pitted dates; 1 cup toasted walnuts; 1/2
cup toasted chopped pecans; 1/2 cup toasted sesame seeds; 3 crushed garlic cloves; 1 cup crushed graham crackers; 2
mashed bananas; 1/2 cup crumbled feta; 1 cup torn basil leaves; 2 cups halved cherry tomatoes; 2 cups cubed day-old
bread; 1 cup thawed frozen corn; 2 cups trimmed green beans; 1 cored and sliced apple; 1 seeded jalapeño; 1 cup
julienned carrots; 4 butterflied chicken breasts; 2 cups hulled strawberries; 1 cup chopped dried apricots; 1 cup
chopped smoked ham; 800g water, 90F; 350g water, 32°C; 1 cup milk, 110 degrees F; 1 cup water, about 105-110°F; 800g
90F water; 1 lb shrimp, peeled, tails removed; 2 carrots, cut into matchsticks; 2 tbsp parsley, plus more for garnish;
1 cup walnuts, optional; 2 avocados, pitted; 1 cup basil, torn; 2 tbsp chopped chives, plus extra; 1 cup sliced jarred
banana peppers; 1 tsp freshly ground coffee; 1 tbsp crushed fennel seeds; 1 cup crushed potato chips; 3 oz sliced
prosciutto; 2 cups shredded green cabbage; 1 tbsp minced dried onion; 2 tbsp cooled melted butter; 1 cup espresso,
cooled; 1 cup water, warm (110°F); 500 g water, 95 degrees; 1 cup buttermilk, 70-75F; 2 tbsp finely minced shallots; 2
cups coarsely chopped toasted hazelnuts; 2 cups packed torn kale leaves; 1/2 cup loosely packed fresh mint; 1 lb
scrubbed baby potatoes; 2 cups peeled and roughly diced sweet potatoes; 1 cup pitted Kalamata olives; 2 tbsp strained
lemon juice; 1 cup squeezed grapefruit juice; 1 cup crumbled cooked bacon; 1 cup crumbled blue cheese; 1 tbsp sugar,
or to taste; 3 eggs, lightly whisked; 3 eggs, separated; 1 cup butter, cut in cubes, chilled; 4 Chopped walnuts; 2
cups SLICED CARROTS; 1 cup diced ham; keep the bone; 1 cup melted, cooled butter; 1 peeled, cored, and sliced pear; 2
tbsp cilantro, plus more for garnish; 1 tbsp oil, plus extra for frying; 1 cup cooked, cooled rice; 2 cups uncooked
rice; 2 cups rice, uncooked; 2 beaten egg whites; 2 seeded cucumbers; 1 cup boiling chicken stock; 2 tbsp toasted
pumpkin seeds; 4 pounded chicken breasts; 2 pressed garlic cloves; 1 tsp freshly cracked black pepper; 1 cup slivered
onion; 1/2 cup sifted cake flour; 1/2 cup melted dark chocolate; 1 cup cold heavy cream.

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **Is `cooked rice` rice, cooked? (held; built: no, it stays flagged).** Matched to `rice`, the grocery list would count cooked cups
   as raw ones. Flip: move words from `_COOKED` to `_PREP_WORDS`; nothing else mentions them.
2. **`sliced almonds`, `shredded coconut`, `crushed tomatoes` stay products (held; built: yes).** Flip: `_SOLD_CUT`.
3. **After a comma a cut is prep (held; built: yes, as before F53).** `almonds, sliced` is almonds, unless the catalog has
   `almonds [sliced]`.
4. **The catalog outranks the word lists (held; built: yes).** Rows made by earlier imports, such as `freshly ground pepper`, keep
   matching. The cost: they are not cleaned up.

**Left as is.** A prep word after the name without a comma (`1 onion chopped`), one in parentheses (`warm water (110°F)`),
and identity words split by a comma before the name (`boneless, skinless chicken thighs`) read as they did.

## Steps

1. [x] The first table, committed on its own.
2. [x] The rules, the split and the catalog check.
3. [x] The second table, measured, then tuned.
4. [x] Spec, Lemon Chicken assertions, no-word-dropped and long-line tests.
5. [x] After the first review: a third table, then the rules above, then every line compared with `main`.
6. [x] Merge with the other open branches tried, full checks.
