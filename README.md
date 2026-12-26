# Velkros shutdown dates

The list of AI model shutdown dates that Velkros uses.

**How it works**

1. Every day, a script reads the official OpenAI, Anthropic and Google shutdown pages.
2. If something changed, it opens a pull request that says what changed.
3. Merging it is the approval. Velkros picks up the new list within a day.

If a page can't be read, nothing changes and GitHub sends an email.

To check right now: open **Actions**, then **Check shutdown dates**, then **Run workflow**.
