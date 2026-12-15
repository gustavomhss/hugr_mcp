// Only included in the isolated expression project. Ordinary apps import the SDK.
import * as sdk from './index.mjs'
declare global {
  const from: typeof sdk.from
  const query: typeof sdk.query
}
