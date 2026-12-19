---
title: hermod
description: 'Mail, calendar and contacts in one calm desktop app that works offline and encrypts mail when you need it.'
category: misc
order: 4
logo: ../../assets/projects/hermod/logo.png
readme:
  repo: dfuchss/hermod
  include: [What you get, Installation]
---

[Hermod](https://github.com/dfuchss/hermod) is a mail client for your existing IMAP and POP3 accounts that also handles calendars and address books over CalDAV and CardDAV. Every message is kept on your computer, so you can read, search and answer mail without a connection; changes are sent once you are back online. It signs and encrypts mail with OpenPGP and S/MIME through your own GnuPG.

It is written in Rust: a headless engine stores mail in SQLite with full-text search, and both the desktop app ([Tauri v2](https://v2.tauri.app/) with a [Leptos](https://leptos.dev/) UI) and a command-line client run on it. Hermod runs on macOS, Linux and Windows, updates itself and is GPL-3.0-or-later licensed. It connects only to your own servers; there is no server of its own and no telemetry.

![Hermod's main window: accounts and folders, the message list and a message with attachments](docs/screenshots/main-dark.png)
