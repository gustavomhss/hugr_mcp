Write publish.ts in strict TypeScript. Use import {table,bind,text,z} from
'./library.ts'. Export const feeds = [bind(...),bind(...),bind(...)].
A first publication includes three table definitions. For migration import
{feeds as old} from './original.ts', reuse old[i].table and export only the
three new bindings. Binding id is exactly the supplier ID. Use the exact
same claims as the corresponding table, declaring all material dimensions.
Use z.strictObject with text for IDs, z.int() and .min/.max for integers,
z.enum for enums. Include at least two valid tests and one invalid full row
per table. Keys are independent unique tuples. Example
    const t=table({id:'bay/mass@1',title:'Net cargo',tags:['mass'],
      claims:{basis:'net kg'},schema:z.strictObject({box:text,mass:z.int().min(0)}),
      keys:[['box']],valid:[{box:'one',mass:12},{box:'two',mass:25}],
      invalid:[{box:'bad',mass:-1}]})
    const feed=bind({id:'bay/report@1',tool:'read_text_file',table:t,claims:t.claims,
      columns:{C:'container',K:'kilograms'},map:{box:'C',mass:'K'},
      samples:[{C:'one',K:12},{C:'two',K:25}]})
Columns map wire names to descriptions. IDs lowercase namespace/name@1.
Use node --experimental-strip-types check.mjs to test your submission.
Library and Zod are already provided. Do not use other dependencies.
