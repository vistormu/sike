# tasks past 21:00 render wrong in week
status: closed

to reproduce: add a task that starts or ends after 21:00 and look at it in week. it does not look right next to the earlier hours.

expected: a late task looks like any other. the range extends past 22:00 by `decisions/0006`.
