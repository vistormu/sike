# 0002 no auth, tailscale is the gate

date: 2026-10-14

## decision

no passwords or login sessions. the app is reachable only over the owner's tailnet; inside, the profile picker selects a user and remembers the choice locally on the device.

## why

two household users on a private tailnet have no need for password friction on every device.

## consequences

- anyone on the tailnet can open any user's world.
- users are separate worlds by convention, not by security boundary.

## revisit

if the app is ever exposed outside the tailnet or shared with untrusted tailnet members.
