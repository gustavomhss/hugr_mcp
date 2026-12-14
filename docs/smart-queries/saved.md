# Save a Studio query and use it in your MCP client

Start `hugr-mcp studio` on the computer that runs your MCP client. Open the private URL from the terminal. Keep that URL private. To try this without provider access, stay in **Sample data**.

1. Choose a question. For a real query, switch to **Live data**, select authorized sources and fill in their fields. **Review query** checks the request budget without reading providers.
2. Select **Save**. Give it a non-sensitive ID such as `checkout_today` and confirm **Review selection** for live queries. Check the scope and request limit, then choose **Save & copy MCP config**. Saving never reads providers. If your browser blocks clipboard access, copy the selected text.
3. Add the entry under `mcpServers` in your client. Preserve any existing servers. For a live profile, supply the same read-only credentials and authorized account context through the client's environment. Reconnect. Studio may be stopped.
4. Ask the agent to call `sq_checkout_today` with `{}` and explain the window, coverage and remaining uncertainties. Each server startup takes a new snapshot. Each invocation reads the same snapshot until reconnect.

**Exchange → Saved on this device** lists the private library across Studio restarts, including when the local port changes. **Copy MCP config** copies the command again. **Open in Studio** restores the saved live settings, including the selected sources, time bounds and attestations. Recheck coverage and account identity whenever the scope changes. Save revisions under a fresh ID. Removing a profile prevents new starts with that entry. Disconnect clients to discard already running snapshots.

## What is saved

- **Sample** saves only the recipe. Studio and MCP use the default synthetic sources and scenario.
- **Live** saves the validated question and its private host selection, including fixed periods, provider IDs, confirmations and any entered order and posting data. Starting this MCP server reads providers and may incur charges. Old windows can expire. Reopen the form, adjust the dates and save a new profile.
- **Export recipe** only exports the question, including its ID. No bindings, credentials or records are exported. The public site and offline HTML continue to use browser-only storage.
- **Agent queries** in Exchange are multi-diagnostic plans. They use a separate, explicitly selected diagnostic snapshot through `--compose`.

Profiles are local plaintext JSON under `~/.hugr-mcp/queries` on a POSIX host. Both directories must be private to your OS user (0700). Files are created with mode 0600. Studio stores up to 50 profiles. Keep the directory private and out of version control. Never put credentials into a form field. Set them in the host environment, as described in the [live source guide](live-sources.md).

The generated config includes local executable paths and a SHA-256 fingerprint of the recipe and private selection. Replacing the profile with a different selection invalidates that config. The fingerprint does not cover environment variables, provider account identity or the installed binary. A client must have access to the same home directory and installation. If a package cache is cleared or you move the installation, start Studio again and copy a fresh configuration.

## Terminal checks

Run `hugr-mcp --query-list` for IDs and live flags. To run a single saved query outside MCP, use `hugr-mcp --query-run checkout_today`. A live profile will read the selected APIs. For stdio, prefer the pinned command produced by Studio. The shorter `hugr-mcp --query-serve checkout_today` follows the current contents of that ID.
