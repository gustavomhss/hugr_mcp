// Single release identity shared by the launcher, setup, build and consumer checks.
export const version = "2.0.0-dev.0";
export const tag = "v" + version;
export const packageName = "hugr-mcp";
export const archiveName = packageName + "-" + version + ".tgz";
export const archive = "https://github.com/gustavomhss/hugr_mcp/releases/download/" + tag + "/" + archiveName;
