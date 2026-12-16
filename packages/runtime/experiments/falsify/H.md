Write publish.json, a JSON array. For a first publication include three
contracts, three offers and three integrations. For migration read
original.json and include only three new offers and three new integrations.
Use exactly the supplier ID as offer.id. The integration and contract IDs
are your choice. Each offer is exactly
{"kind":"offer","id":"bay/report@1","title":"Net cargo","tags":["mass"],"claims":{"basis":"net kg"},"tool":"read_text_file","columns":{"C":"container","K":"kilograms"},"samples":[{"C":"one","K":12},{"C":"two","K":25}]}.
Columns map wire names to descriptions. Use the exact same claims for the
corresponding offer and contract, declaring all material dimensions.
See GUIDE.md for other formats. Only the publication format applies here.
Use node --experimental-strip-types check.mjs to test your submission.
The host installs the data. No need to use a CLI to publish this file.
