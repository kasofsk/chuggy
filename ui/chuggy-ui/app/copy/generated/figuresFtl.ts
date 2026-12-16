export const figuresFtl = `## The words a figure is read with: why one is absent, what a cost is, and
## the units a quantity is counted in.

figures-absent-instant = No instant
figures-absent-run = No { -run } figures yet
figures-absent-cost = No cost measured
figures-absent-tokens = No tokens measured
figures-absent-duration = No duration measured
figures-absent-revision = No earlier { -revision } read
figures-absent-waiting = Waiting
figures-basis-list = list
figures-basis-mixed = mixed
figures-basis-title = List price, not a bill
figures-cost-capped = { $spent } of { $cap }
figures-tokens = tok
figures-ago = { $elapsed } ago
figures-since = { $happened } { $elapsed } ago
figures-happened-started = Started
figures-happened-prepared = Prepared
figures-happened-asked = Asked
figures-happened-answered = Answered
figures-happened-withdrawn = Withdrawn

## An instant within the year: its month, its day and its clock; and a span
## of two instants on different days.

figures-instant-in-year = { $month } { $day } { $clock }
figures-instant-span = { $from }–{ $to }
figures-month-january = Jan
figures-month-february = Feb
figures-month-march = Mar
figures-month-april = Apr
figures-month-may = May
figures-month-june = Jun
figures-month-july = Jul
figures-month-august = Aug
figures-month-september = Sep
figures-month-october = Oct
figures-month-november = Nov
figures-month-december = Dec

## The units a quantity somebody set is counted in.

figures-quantity = { $figure } { $unit }
figures-unit-percent = %
figures-unit-hours = h
figures-unit-minutes = min
figures-unit-seconds = s
figures-unit-milliseconds = ms
figures-unit-gibibytes = GiB
figures-unit-mebibytes = MiB
figures-unit-kibibytes = KiB
figures-unit-bytes = bytes
figures-unit-tokens = tokens
figures-unit-calls = calls
figures-unit-tickets = { -ticket(form: "plural") }
figures-unit-pages = pages
figures-unit-changes = { $count ->
    [one] change
   *[other] changes
}
`;
