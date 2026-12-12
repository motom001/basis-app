# API keys

**English** · [Deutsch](api-keys.de.md)

Other programs – a scanner, a script, a home automation – reach the app with an **API key**. Every person creates their keys themselves under **My account**, at most 50 per person. Through a key every person works with their **everyday permissions**, never with administration permissions – even someone who manages the app. Best create a person of its own for a program (e.g. "Scanner"), sign in as that person and create the key there.

- **Name** – what the key is for, e.g. "Scanner study".
- **Permission** (level) – one of three:
  - _read only_ – reads everything the person may read, changes nothing.
  - _read and write_ – reads and changes everything the person may.
  - _one tool only_ – uses **only** one tool the app offers for it (for example the counters for a wall display). Everything else gets `403`. Intended for home automation, wall tablets and displays: if the key gets lost, someone learns at most what this tool shows. The app decides which tools it offers here.
- **Expiry date** – optional. Once it has passed, the key no longer works.

The key is **only visible in full once**, directly after creating it; afterwards the app only shows its beginning. Only a checksum (SHA-256) is stored. Whoever loses a key creates a new one and deletes the old one.

## Fresh sign-in and notice

Creating a key that reads or writes – and giving such a key a later expiry date or removing its expiry date – needs a **fresh sign-in**: if you signed in too long ago, the app asks for your password again. The person then gets a **notice** (usually an e-mail) that a new access to their account exists. A key of the level _one tool only_ for a tool that only reads needs neither. Renaming a key or bringing its expiry date forward never needs a fresh sign-in.

## Permissions and end

A key has at most the permissions of its person, cut down to its level. If the person is locked, their keys stop working at once and are deleted; if the account is deleted, its keys go with it. Keys never carry administration rights, and a key cannot create, change or delete keys.

The list shows for every key its level, expiry date and when it was **last used** (updated at most once a minute). Administrators see the keys of everyone and can delete any of them.

## First call

```sh
curl -H "Authorization: Bearer bas_key_…" https://app.example.org/api/…
```

An unknown, expired or deleted key, or one whose person is locked, gets `401` with a sentence saying why.
