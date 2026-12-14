# Compose a Smart Query in Studio

Open **Exchange** to search 47 questions by topic, provider or diagnostic ID. The eight recipes use the sample and live data forms. The 39 agent questions open as editable plans. The **Three or more sources** filter narrows the catalog to larger plans. Use **Compose** to start with two editable sources from the 108 published diagnostics.

## Ask whether the install stage slowed down

1. Click **Compose**. The example combines Vercel artifact storage and build cache evidence. Check that your two manifests and the compared builds belong to the same project.
2. Under **Source 02**, click **Filter & aggregate** and remove the original check. Choose the `rows` table, add a **Row filter** and set `stage` equal to `install`.
3. Choose **Maximum** for `deltaSeconds` and **greater than** zero. Both conditions now apply to the same build stage. A slowdown in the compile stage alone cannot satisfy this check.
4. Under **Match evidence across sources**, add a match for `project` in both diagnostics. Choose **identity**. For a row-based identity or timestamp, choose a filtered check under **Value from**. That check must select exactly one row.
5. Leave **All checks pass** selected to require the artifact and stage evidence together. To skip build collection when the artifact checks fail, expand **Require these sources to pass** under **Source 02** and select **Source 01**. A blocked dependency can make the answer inconclusive.
6. Inspect the request, save under a short alias and review the selection in your MCP host. Studio does not read the selection file or run diagnostic plans in the browser.

Version 2 supports two to six distinct diagnostics with up to four checks each. Add source arguments only when the selected diagnostic requires them. A check marked **Require this check for a conclusive answer** acts as a prerequisite. Keep at least one ordinary check per source. A missing prerequisite or mismatched scope can withhold a conclusion even under **Any check passes**. Review existing version 1 plans before choosing **Edit as version 2**. Combine multiple checks over the same table into one filtered aggregate.

## Share a question

**Export** writes a version 1 JSON envelope with `version`, `kind`, `id` and either `recipe` or `plan`. The payload has its own version. **Import** accepts this format and original Studio recipes, up to 32 KiB. To export for older recipe clients, select **Download the original recipe format**. The **Recipe JSON** preview also retains that format.

An export includes field names, conditions, filters, values and the query alias. Review them for private information. Diagnostic arguments are allowed only in private local profiles. Remove them before sharing. Host bindings, selection paths, records and credentials stay outside the question. Never enter credentials in the composer. Opening or importing a question does not call providers.

## Connect and run

Local Studio saves immutable profiles under `~/.hugr-mcp/queries`. Open **Exchange → Saved on this device** to edit a copy, copy a configuration or remove a profile. Use a new ID for revisions. Offline Studio uses browser storage and supports only portable questions.

For a saved composition, enter the absolute path of an authorized selection when copying the MCP configuration. The browser adds the path to the copied arguments only. The fingerprint pins the saved question. The selection file remains separate and must be reviewed before connecting. Your MCP host enforces the selected diagnostics and their argument and result contracts. Reads can incur provider charges.

Use `--query-catalog` to inspect the same questions from the CLI. The following commands show the required file arguments. Substitute your own absolute paths. The first runs a recipe with sample data. The second executes a composition against an authorized selection.

```sh
hugr-mcp --query-execute /absolute/path/recipe.json
hugr-mcp --query-execute /absolute/path/my_query.json /absolute/path/selection.json
```

A live recipe takes a separate live host file as the second path. [Studio setup and provider requirements](README.md#run-studio-with-local-providers) cover sample and live recipes.
