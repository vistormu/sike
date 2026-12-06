# 0005 when decides the tab, areas are the tag system

date: 2026-10-15

## decision

a task has exactly one when (weekly, date, pending, or someday), and its when determines which tab shows it. a task belongs to one named area, and each area picks a color from the fixed palette. users may create as many areas as they like, and deleting an area is refused while any task belongs to it.

## why

a task is always the same entity whose placement defines its role, and one area per task keeps categorization minimal without tag sprawl.

## consequences

- no task kind field, no separate tags table, and no parent-child task hierarchy.
- pending and someday group by area; upcoming groups by date.

## revisit

if a real need for multiple areas on one task shows up repeatedly.
