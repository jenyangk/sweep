# muniee

Small time and scanning tools that run in the browser, one per subdomain of muniee.com.

## Site

**Tool**:
One app on its own subdomain: sweep, cron, timezones or timeformats.
_Avoid_: app (in copy), site

**Landing**:
The page at muniee.com that lists the tools.

**Command palette**:
The shared search that opens from any tool's header and reads smart input such as a time, a zone or a cron expression.

## sweep

**Scan**:
One decoded QR code, with where and when it was read.

**Pairing**:
Linking two devices so their scans appear on both. A session holds exactly two devices: the host and one peer.
_Avoid_: sync session, connection

**Host**:
The device that started pairing and shows the pairing QR.

**Peer**:
The device that scanned the pairing QR.

**Relay**:
The server that passes encrypted messages between a host and its peer. It never sees a scan in plain text.

**Remote scan**:
A scan that arrived from the paired device. It is never sent back.

## cron

**Expression**:
A 5- or 6-field cron schedule as the user typed it.

**Run**:
One moment an expression fires, in a chosen zone.

**Platform**:
A scheduler with its own cron rules and zone: GitHub Actions, Cloudflare Cron Triggers, Kubernetes, AWS EventBridge.

## timezones

**Zone**:
An IANA time zone the user has listed.
_Avoid_: city, timezone offset

**Home zone**:
The listed zone that the planner's day starts from.

**Working hours**:
The hours a zone counts as working, 09:00 to 17:00 on weekdays unless the user changes them.

**Overlap**:
Hours when every listed zone is within its working hours.

**Clock change**:
A moment when a zone's UTC offset changes, such as the start or end of daylight saving time.
_Avoid_: DST switch
