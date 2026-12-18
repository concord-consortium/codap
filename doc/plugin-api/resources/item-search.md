# itemSearch

> **Applies to:** CODAP v3 · **Verified:** 2026-10-21
> · Parts of this page are generated — see [conventions](../conventions.md).

Finds the items in a data context that satisfy a simple comparison, such as `Diet==meat` or
`Mass>100`, and then returns them, deletes them or moves them. Plugins use it to work with a
subset of a data set's rows without reading every item.

An item is one flat row of a data set: it holds a value for every attribute, in every collection.
So unlike [`caseSearch`](case-search.md), `itemSearch` searches the whole data context at once,
and an expression may name an attribute from any collection. See
[the index's terminology](../README.md#terminology) for how items and cases relate.

## Supported actions

<!-- BEGIN GENERATED: actions -->
| Action | Supported |
|---|---|
| `get` | ✓ |
| `create` | — |
| `update` | — |
| `delete` | ✓ |
| `notify` | ✓ |
| `register` | — |
| `unregister` | — |
<!-- END GENERATED: actions -->

## Resource selector patterns

<!-- BEGIN GENERATED: selectors -->
| Pattern | Actions |
|---|---|
| `dataContext[<context>].itemSearch[<search-expression>]` | get, delete, notify |
<!-- END GENERATED: selectors -->

There is no `collection` segment: items belong to the data context, not to one collection.

<!-- BEGIN GENERATED: scope -->
This resource is scoped to a data context. Omitting one selects `#default`, your plugin's
own data context — see [the index](../README.md#the-default-data-context).
<!-- END GENERATED: scope -->

## Search expressions

A search expression is either `*`, which matches every item, or a single comparison:

```
<left> <operator> <right>
```

- **`<operator>`** is one of `==`, `!=`, `<`, `<=`, `>` or `>=`.
- **Each side** is either the name of an attribute or a value. At least one side must name an
  attribute of the data context, in any of its collections. Names must match exactly, including
  case.
- **A value** is read as a number if it looks like one, as a boolean if it is `true` or
  `false`, and as text otherwise. Do not quote text: `Diet==meat`, not `Diet=="meat"`. Quotes
  become part of the text and match nothing.
- **Spaces around either side are ignored**, so `Mass > 100` and `Mass>100` are the same. (v2
  kept trailing spaces on a side that also had leading ones, so avoid spaces on both ends.) Spaces
  inside a name or value are kept: `Common name==Red fox` compares the attribute `Common name`
  with the text `Red fox`.
- **An empty right side matches empty values.** `Habitat==` finds the items with no `Habitat`,
  and also those whose `Habitat` is `0`. This is new in v3: v2 treated an expression with nothing
  after the operator as invalid.

Only the first comparison is read. Anything after it is not rejected but becomes part of the
value, so `Mass>100 and Diet==meat` compares `Mass` with the text `100 and Diet` and matches
nothing. There is no `and` or `or`, and no way to compare against a value that contains `=`, `!`, `<`,
`>` or `]`. There is no formula search for items; to search with a formula, use
[`caseFormulaSearch`](case-formula-search.md) on the data context's last collection, where each
case corresponds to one item.

Comparison is evaluated for each item using that item's values. `<`, `<=`, `>` and `>=` compare
numbers numerically, so `Mass>100` behaves as expected for a numeric attribute. An empty value
compares as `0`, so `Mass<100` also finds the items with no `Mass`. In the same way, `==false`
and `==0` also match empty values. (In v2 this held only for a value sent as empty. An item
created without any value for an attribute had none stored, and matched none of these.)

Items the user has set aside, and items hidden by the data set's filter formula, are never
matched, so `get`, `delete` and `notify` all leave them alone.

## Values

### What `get` returns

`get` takes no `values`. The response's `values` is an array of the matching items, in the data
context's item order. It is empty when no item matches. Each item is an object:

| Property | Notes |
|---|---|
| `id` | the item's id. It is not the id of any case |
| `values` | the item's values, keyed by attribute name — every attribute of the data context, in every collection. An empty value is `""` |

### What `delete` does

`delete` takes no `values`. It deletes every matching item, and with them the cases they make
up. A parent case left with no child cases is deleted too. The response's `values` is an array
of the deleted items' ids; it is empty when no item matched.

### What `notify` does

`notify` moves the matching items to a new place in the data context's item order. The order of
items decides the order of cases in a case table and of the rows a plugin reads back.

| Property | Type | Notes |
|---|---|---|
| `itemOrder` | String, Number or Array | required. `"first"` moves the matching items to the start, and `"last"` to the end. An array of numbers gives each matching item its own position, below. Any other single value is a position that every matching item moves to, one after another, as in v2, so the moved items need not keep their order: those that start at or after the position end up reversed. A single `0` is refused like a missing value, as in v2; use `"first"` |

With `"first"` or `"last"`, the matching items keep their order relative to one another. v2 kept
it for `"last"` but reversed it for `"first"`, so a plugin that must also run there should not
depend on the order among the items it moves.

With an array, the first matching item moves to the position given by the array's first number,
the second matching item to the second number, and so on. A position counts the other items,
starting at `0`, including items that are set aside or hidden by a filter formula. v2 also
counted set-aside items, and items deleted earlier in the session, which CODAP no longer keeps. The
moves happen one after another, so a later move can shift an item moved earlier. A matching item
with no entry in the array, or `null`, stays where it is. As in v2:

- Positions given as text are converted to numbers, so `"3"` is `3`, and other text, such as
  `"abc"`, is `0`.
- A fraction is dropped, so `1.5` is `1`.
- A negative position counts back from the end, so `-1` puts the item just before the last item.
- A position past the end puts the item at the end.
- `"first"` and `"last"` in the array put that item at the start or the end.

`notify` replies `{ "success": true }`, including when no item matched.

## Examples

The examples use a data context `Mammals` grouped by `Diet`: a parent collection Diets holds
`Diet`, and a child collection Mammals holds `Mammal`, `Habitat` and `Mass`. Each item holds all
four values.

**Find the mammals that live in water.**

```json
{
  "action": "get",
  "resource": "dataContext[Mammals].itemSearch[Habitat==water]"
}
```

```json
{
  "success": true,
  "values": [
    {
      "id": 21,
      "values": { "Diet": "meat", "Mammal": "Killer Whale", "Habitat": "water", "Mass": 4000 }
    },
    {
      "id": 25,
      "values": { "Diet": "meat", "Mammal": "Walrus", "Habitat": "water", "Mass": 1500 }
    }
  ]
}
```

**Delete the heavy mammals.**

```json
{
  "action": "delete",
  "resource": "dataContext[Mammals].itemSearch[Mass>=2000]"
}
```

```json
{
  "success": true,
  "values": [3, 21]
}
```

**Move the plant eaters to the end.**

```json
{
  "action": "notify",
  "resource": "dataContext[Mammals].itemSearch[Diet==plants]",
  "values": { "itemOrder": "last" }
}
```

```json
{ "success": true }
```

**Collect a value from each matching item.**

```js
// sendRequest stands for however your plugin sends requests — see "Sending requests and
// receiving notifications" in the index.
sendRequest({
  action: "get",
  resource: "dataContext[Mammals].itemSearch[Mass<100]"
}, response => {
  if (response.success) {
    const smallMammals = response.values.map(item => item.values.Mammal)
    // ...
  }
})
```

## Known limitations

**Matching items pair with `itemOrder` entries in the current item order.** CODAP lists the items
that match in the data context's current order, and with an array the first of them takes the
first entry. v2 listed them in the order they were created, whatever the current order, so after a
sort or an earlier move the same array can pair entries with different items. Read the items with
`get` first if the pairing matters.

**The text `true` and `false` matches as a boolean.** `Endangered==true` finds the items a plugin
created with `"Endangered": true`, as in v2. CODAP keeps every value as text, so the
text `true` typed into a table, imported from a file, or set by a checkbox matches too, where v2
compared it as text and did not match. This is a deliberate difference. As in v2,
`Endangered==false` also finds the items with an empty value or `0`, `Endangered==1` finds the
`true` items, and `Endangered==true` finds the items holding `1`. An item created without the
attribute matches `Endangered==false` too, where v2 did not match it.

## Notifications

`get` sends none. `delete` sends `deleteCases` for every case it removes, in every collection, with
their ids in `caseIDs` as in v2, then `deleteItems` with the deleted items' ids (new in v3). `notify`
sends `moveCases`. Both use `dataContextChangeNotice[<context>]`. Whether the plugin that asked is
sent these is provisional; see [your own changes](../notifications.md#receiving-them).
`moveCases` is sent only when the order changes, and does not list the moved cases, as in v2; read
the cases again if you need their new order. See [the notification
catalog](../notifications.md#data-changes--datacontextchangenoticecontext).

## Errors

| Error | Condition |
|---|---|
| `DataContext not found` | The selector names a data context that does not exist |
| `Unable to parse query.` | The search expression is missing or empty, is neither `*` nor a comparison, or names no attribute of the data context |
| `A values object is required for this request.` | `notify` with no `values` |
| `<action> <resource>: <field> required` | `notify` whose `values` has no `itemOrder`, or an `itemOrder` of `0`, `""`, `false`, `null` or `NaN`, as v2's truthiness check refused them |

v2 reported an invalid expression, and a `notify` with no `itemOrder`, with `success: false` and
no error message. v3 adds the messages. v2 reported a data context that does not exist as an
error saying it could not resolve the data context.

## See also

- [`itemCount`](item-count.md) to count a data context's items
- [`caseSearch`](case-search.md) to search the cases of one collection, and
  [`caseFormulaSearch`](case-formula-search.md) to search them with a formula
- [The resource index](../README.md) for the request envelope, the `#default` rule, and the
  difference between cases and items
- [The notification catalog](../notifications.md) for the data-change notifications
