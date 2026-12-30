"""Invented ingredient lines with the right split into identity and prep (F53).

`line | name | qualifiers, each in [] | modifiers`. The answers were written before the parser was
changed, from one question: would you buy or keep it under that name (identity), or do it to the
food for this recipe (prep)? Identity stays in the name or a qualifier; prep goes to the modifiers,
in written order. Never fit an answer to the parser: a line it gets wrong belongs in `KNOWN_MISSES`.
"""

from typing import NamedTuple


class PrepSample(NamedTuple):
    line: str
    name: str
    qualifiers: list[str]
    modifiers: str | None


def _read(table: str) -> list[PrepSample]:
    samples = []
    for row in table.strip().splitlines():
        if not row.strip():
            continue
        line, name, qualifiers, modifiers = (cell.strip() for cell in row.split("|"))
        samples.append(PrepSample(line, name, qualifiers.strip("[]").split("][") if qualifiers else [], modifiers or None))
    return samples


# Written before the parser change, and used while tuning it.
TUNING_SAMPLES = _read("""
1 lb ground beef | ground beef | |
500g ground pork | ground pork | |
2 tsp ground cumin | ground cumin | |
1/4 tsp ground cinnamon | ground cinnamon | |
1 tsp ground black pepper | ground black pepper | |
1 cup crushed tomatoes | crushed tomatoes | |
1/2 tsp crushed red pepper flakes | crushed red pepper flakes | |
1 cup crushed pineapple | crushed pineapple | |
1 tsp smoked paprika | smoked paprika | |
4 oz smoked salmon | smoked salmon | |
1 tsp dried oregano | dried oregano | |
1/2 cup dried cranberries | dried cranberries | |
2 cups frozen peas | frozen peas | |
1 cup frozen chopped spinach | frozen chopped spinach | |
1/2 cup sun-dried tomatoes | sun-dried tomatoes | |
1/2 cup sliced almonds | sliced almonds | |
1/4 cup slivered almonds | slivered almonds | |
1 cup flaked almonds | flaked almonds | |
1 cup shredded coconut | shredded coconut | |
2 cups shredded wheat | shredded wheat | |
1 tbsp toasted sesame oil | toasted sesame oil | |
1 cup roasted peanuts | roasted peanuts | |
1/2 cup roasted red peppers | roasted red peppers | |
400g minced beef | minced beef | |
500g minced lamb | minced lamb | |
1/2 cup powdered sugar | powdered sugar | |
1 cup rolled oats | rolled oats | |
1 cup evaporated milk | evaporated milk | |
1/2 cup condensed milk | condensed milk | |
1 cup whipped cream | whipped cream | |
1 cup whipping cream | whipping cream | |
1 cup sour cream | sour cream | |
2 tbsp hot sauce | hot sauce | |
4 hot dogs | hot dogs | |
2 hot Italian sausages | hot Italian sausages | |
1 cup cold brew coffee | cold brew coffee | |
2 tbsp cold-pressed rapeseed oil | cold-pressed rapeseed oil | |
1 cup steel-cut oats | steel-cut oats | |
1 cup cracked wheat | cracked wheat | |
1 cup hulled barley | hulled barley | |
4 slices seeded bread | slices seeded bread | |
1 cup blanched almond flour | blanched almond flour | |
1 cup baked beans | baked beans | |
2 cubed steaks | cubed steaks | |
2 cups riced cauliflower | riced cauliflower | |
1 cup strained yogurt | strained yogurt | |
1 cup pickled onions | pickled onions | |
2 tbsp candied ginger | candied ginger | |
1 tsp granulated garlic | granulated garlic | |
2 tbsp prepared horseradish | prepared horseradish | |
2 lb boneless chicken thighs | boneless chicken thighs | |
1/4 cup fresh parsley | fresh parsley | |
2 cups baby spinach | baby spinach | |
3 tbsp unsalted butter | unsalted butter | |
1 tbsp extra-virgin olive oil | extra-virgin olive oil | |
1 cup half-and-half | half-and-half | |
2 cups shortcut bacon | shortcut bacon | |
1 cup packaged stuffing | packaged stuffing | |
2 tbsp coldwater shrimp paste | coldwater shrimp paste | |
1/4 tsp freshly ground pepper | pepper | | freshly ground
1 tsp freshly ground black pepper | black pepper | | freshly ground
1/2 tsp fresh ground pepper | pepper | | fresh ground
1/2 tsp coarsely ground black pepper | black pepper | | coarsely ground
1/8 tsp freshly grated nutmeg | nutmeg | | freshly grated
2 tbsp freshly squeezed lemon juice | lemon juice | | freshly squeezed
1/2 cup fresh-squeezed orange juice | orange juice | | fresh-squeezed
2 tbsp chopped fresh parsley | fresh parsley | | chopped
1/4 cup finely chopped fresh cilantro | fresh cilantro | | finely chopped
1 cup chopped onion | onion | | chopped
1 cup finely chopped onion | onion | | finely chopped
2 cups roughly chopped kale | kale | | roughly chopped
1 cup diced celery | celery | | diced
1 cup very thinly sliced red onion | red onion | | very thinly sliced
2 cups sliced mushrooms | mushrooms | | sliced
1 tbsp minced garlic | garlic | | minced
2 tsp minced fresh ginger | fresh ginger | | minced
1 cup grated Parmesan | Parmesan | | grated
2 cups shredded mozzarella | mozzarella | | shredded
2 cups shredded cooked chicken | chicken | | shredded cooked
1/2 cup melted butter | butter | | melted
4 tbsp softened butter | butter | | softened
1/2 cup cold butter | butter | | cold
1/2 cup cold unsalted butter | unsalted butter | | cold
1 cup cold water | water | | cold
1 cup ice-cold water | water | | ice-cold
1 cup warm milk | milk | | warm
2 cups boiling water | water | | boiling
1 cup hot water | water | | hot
2 cups hot chicken broth | chicken broth | | hot
1 cup lukewarm water | water | | lukewarm
4 tbsp room temperature butter | butter | | room temperature
1 cup room-temperature cream cheese | cream cheese | | room-temperature
1 cup packed brown sugar | brown sugar | | packed
1/2 cup firmly packed light brown sugar | light brown sugar | | firmly packed
2 cups sifted powdered sugar | powdered sugar | | sifted
1 beaten egg | egg | | beaten
2 lightly beaten eggs | eggs | | lightly beaten
1 large beaten egg | egg | [large] | beaten
2 cups cooked rice | rice | | cooked
1 cup cooked quinoa | quinoa | | cooked
3 hard-boiled eggs | eggs | | hard-boiled
1 lb peeled shrimp | shrimp | | peeled
1 lb peeled and deveined shrimp | shrimp | | peeled and deveined
2 lb peeled & cubed potatoes | potatoes | | peeled & cubed
2 cups peeled, cubed butternut squash | butternut squash | | peeled, cubed
1 cup pitted dates | dates | | pitted
1 cup toasted walnuts | walnuts | | toasted
1/2 cup toasted chopped pecans | pecans | | toasted chopped
1/2 cup toasted sesame seeds | sesame seeds | | toasted
3 crushed garlic cloves | garlic cloves | | crushed
1 cup crushed graham crackers | graham crackers | | crushed
2 mashed bananas | bananas | | mashed
1/2 cup crumbled feta | feta | | crumbled
1 cup torn basil leaves | basil leaves | | torn
2 cups halved cherry tomatoes | cherry tomatoes | | halved
2 cups cubed day-old bread | day-old bread | | cubed
1 cup thawed frozen corn | frozen corn | | thawed
1 cup drained chickpeas | chickpeas | | drained
1 cup rinsed and drained black beans | black beans | | rinsed and drained
2 cups trimmed green beans | green beans | | trimmed
1 cored and sliced apple | apple | | cored and sliced
1 seeded jalapeño | jalapeño | | seeded
1 cup julienned carrots | carrots | | julienned
4 butterflied chicken breasts | chicken breasts | | butterflied
2 cups hulled strawberries | strawberries | | hulled
1 cup soaked raw cashews | raw cashews | | soaked
1 cup chopped dried apricots | dried apricots | | chopped
1 cup chopped smoked ham | smoked ham | | chopped
1/2 cup minced crushed pineapple | crushed pineapple | | minced
800g water, 90F | water | | 90F
350g water, 32°C | water | | 32°C
1 cup milk, 110 degrees F | milk | | 110 degrees F
1 cup water, about 105-110°F | water | | about 105-110°F
800g 90F water | water | | 90F
6x chicken, breast, skinless, boneless, butterflied, pounded to 1/4-inch thickness | chicken | [breast][skinless][boneless] | butterflied, pounded to 1/4-inch thickness
1 lb shrimp, peeled, tails removed | shrimp | | peeled, tails removed
1 lb beef, ground | beef | [ground] |
1 tsp coriander, ground | coriander | [ground] |
1 tsp paprika, smoked | paprika | [smoked] |
1 tsp oregano, dried | oregano | [dried] |
2 cups peas, frozen | peas | [frozen] |
2 cups peas, frozen, thawed | peas | [frozen] | thawed
1/4 tsp pepper, black, freshly ground | pepper | [black] | freshly ground
1 cup butter, unsalted, room temperature | butter | [unsalted] | room temperature
1 cup butter, unsalted, at room temperature | butter | [unsalted] | at room temperature
2 tbsp olive oil, cold-pressed | olive oil | [cold-pressed] |
1 cup oats, steel-cut | oats | [steel-cut] |
2 carrots, cut into matchsticks | carrots | | cut into matchsticks
2 peppers, seeded and diced | peppers | | seeded and diced
1 lb tofu, extra-firm, pressed | tofu | [extra-firm] | pressed
2 tbsp parsley, plus more for garnish | parsley | | plus more for garnish
1 cup walnuts, optional | walnuts | | optional
2 avocados, pitted | avocados | | pitted
1 cup basil, torn | basil | | torn
2 limes, juiced and zested | limes | | juiced and zested
3 eggs, hard-boiled, halved | eggs | | hard-boiled, halved
1 tbsp capers, drained | capers | | drained
1 cup cashews, raw, soaked overnight | cashews | [raw] | soaked overnight
1 cup tuna, oil-packed | tuna | [oil-packed] |
2 tbsp chopped chives, plus extra | chives | | chopped, plus extra
2 cups sliced leeks, white part only | leeks | [white part only] | sliced
1 cup finely diced onion, yellow; reserve half | onion | [yellow] | finely diced; reserve half
1 cup chopped | chopped | |
2 cups sliced, peeled | sliced | | peeled
1 cup chopped, for garnish | chopped | | for garnish
1 cup sliced jarred banana peppers | jarred banana peppers | | sliced
""")
