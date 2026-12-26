# Recorded conversations

Real Claude Code 2.1.358 conversations with Haiku about a made-up project, one record of an Adjutant session per line, as the daemon stores them. Each one is a scenario of `reduce.test.ts`.

**This repo is public.** A recording holds local paths, user names, command names and settings, so before a fixture is pushed:

1. Record in a made-up project, without the user's own settings and MCP servers.
2. Drop the messages the daemon doesn't store, and most fields the reducer does not read.
3. Replace paths with `/work/greeter`, and ids with short ones.
4. Have a person read it in full.

`text-and-tools.jsonl` also holds the live text deltas, which the daemon forwards but never stores.
