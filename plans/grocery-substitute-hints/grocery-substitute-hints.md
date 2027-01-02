# F41: substitutes from the pantry, named after Generate

**Goal.** When Generate adds an ingredient to the list and the pantry holds a substitute for the recipe line
that needs it, the notice says so. Advice only (owner, 2026-12-10): the ingredient is added all the same, and
the user decides. No schema change.

> You have olive oil, which can replace the butter in Pancakes (75 mL for 100 g). Then you need not buy
> butter for these meals.

## The rule

After the plan is made (`plan_generation`, untouched), `advise_substitutes` reads it and looks at each
ingredient the run was **short of**: one it added, raised or put back, or one the user's own line covers too
little of. An ingredient already covered gets no advice, so generating again gives none.

For each recipe line of that ingredient, in the meals the list must cover (F55's *needed*), a substitute is
named only when the pantry surely has enough:

| Case | Result |
|---|---|
| Stock a planned meal needs, from this week on, also in weeks not generated yet | Taken off first; only the rest is offered |
| A planned need of the substitute that does not convert | Nothing offered: nobody knows what is left |
| A planned need "to taste" | Counts as nothing, as everywhere in generation |
| The substitute has no amount or no unit, or stock that does not convert | Not offered |
| The substitute is on the list, archived, or past its expiry date | Does not count as stock |
| A pack that expires before the day of a meal | Does not count for that meal; planned meals and swaps share the packs so that each gets one it can use. The sum must fit too, as Generate itself counts packs without looking at dates |
| A recipe cooked twice | The stock must cover both times |
| One meal shared by two people | Cooked once |
| A counted meal lists the ingredient without an amount | It is never replaced; "you need not buy" only if the pantry has some left over |
| Several lines that could use the same stock | Each amount is given out once: all advice can be followed together |
| Several substitutes for one line | The first that is enough, by ingredient number |

**Is there still some to buy?** A swap in one recipe does not help another that needs the same ingredient, so
the notice ends with one of two sentences. "Then you need not buy butter" is said only when the meals left
over are covered by butter in the pantry that lasts until their day, and every amount converts. A meal that
lists butter without an amount ("to taste") and keeps it needs some left over after all of that, so with no
butter in the house it is never said. If butter was on the list before this run,
that line may be for a later week, so then all planned meals must be covered. Otherwise: "Still buy butter for
the rest."

**Which lines first.** The largest needs, and no more than it takes to buy none: with 110 g of butter in the
house and needs of 100, 60 and 50 g, replacing the 100 g is enough. Ingredients that then need not be bought at
all get the stock before those that must be bought anyway.

## Writes stay as they were

`_load_substitutes` in the router only reads, apart from the plan's own inputs. The advice itself is worked out
after the commit, from those plain values, so it keeps no other device waiting for the write lock; should it
fail, the answer comes without it. The result
gains one field, `substitutes`; a page or backend without it works as before.

## The notice

Under "… lines added or updated". Two at most stay open, more fold behind a count. No new announcement: it is
part of the text read out when the notice takes the focus. Advice goes away when its ingredient leaves the
list (bought or deleted), and comes back with Undo.

## Decisions

All held: the owner has not answered; each built default flips in the place named.

1. **Stock the plan needs elsewhere (built: only what is left over).** Flip: `planned` in `fits`.
2. **A substitute without an amount, or that does not convert (built: no advice).** The owner's rule is never to
   claim enough when it isn't. Flip: the first lines of `fits`, and a third sentence in `substitutesText`.
3. **Repeats (built: one entry per recipe line, stock for every time, all advice together).**
4. **Offer to take the line off the list (built: no; each line has its own delete).**
5. **Say whether the ingredient must still be bought (built: yes).** Flip: the last sentence in `substitutesText`.
6. **Several substitutes that would do (built: one is named; the open recipe shows all).**
7. **More than two (built: folded).** Flip: `MAX_OPEN_SENTENCES`.

Applies U2, U7, U8, U15 and invariants 6, 10, 11, 13.

## Tests

`test_grocery_substitutes.py`: each row above; then random households. Each is generated twice from the same
rows, without and with substitutes, and the answers and tables must be equal. The advice is checked against a
model that shares no code with the service, and by doing it: with the swaps made and the ingredients "not to
buy" deleted, a new Generate asks for neither them nor the substitutes. Vitest for the texts and the notice;
`e2e/grocery-substitutes.spec.ts` for the whole path.
