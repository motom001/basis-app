# Values at a glance

For a quick overview: how is it now, how was it before, and when does it get tight? None of these controls knows what it shows. Your app gives its data, the unit and the limits. System health in the Workbench is made of them, and so is your overview of temperatures, solar power or stocks.

## A value with the time before

Move over a curve, or reach it with Tab and use the arrow keys: time and value of that point stand at the top right.

<!-- example: trends -->

- **`format`** writes a value with its unit. Every number on the curve goes through it.
- **`from` and `to`** set the range. Percentages go up to 100, otherwise a quiet 3 % looks like a mountain. Without them the curve begins at 0 and ends a little above the highest value.
- **`null`** is a value that was not measured. The curve has a gap there; do not fill it with a 0 or a guess.
- **`now`** when you have a newer value than the last point.
- **`Trends`** puts several side by side, and below each other on a phone. One curve shows one thing: two units belong into two curves.

## How full something is

<!-- example: fill-levels -->

- **`marks`** show where the warning begins and where the limit is.
- **`tone`** colours the bar when its state is good or bad. Say the same in `state` with a word, because not everybody sees the colour. Without `tone` the bar has the accent colour and judges nothing.
- **The numbers stand below it.** A bar alone does not say whether 7 % are 2 GB or 2 TB.
- **`share={null}`** when it cannot be measured: no bar, and your text says why.

## A table only to read

Measured values often have no page behind them. Leave `href` out, and the rows lead nowhere.

<!-- example: table-to-read -->

On a phone every column stays, each value with its title, because no other page shows the rest. When the rows do lead somewhere, take [a table with links](tables.md#a-table).
