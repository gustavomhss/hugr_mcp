import {table,bind,text,z} from './library.ts'

const passes = table({
  id: 'imagery/pass-forecast@1',
  title: 'Crop imagery pass forecasts',
  tags: ["forecast", "global pass", "acquisition", "district", "strip capacity", "cloud coverage", "downlink pool"],
  claims: {
    publication: "Each publication has a unique identifier and an absolute minute when it became known",
    revisions: "Higher revision numbers replace lower ones for the same entity",
    entity: "Globally identified pass",
    coverage: "Agricultural district covered by the pass",
    acquisition: "Scheduled absolute minute",
    capacity: "Maximum available whole strips",
    clouds: "Forecast cloud coverage in percent",
    downlink: "MiB consumed per strip in the specified downlink pool"
  },
  schema: z.strictObject({
    acquisitionMinute: z.int(),
    passId: text,
    knownMinute: z.int(),
    publicationId: text,
    stripCapacity: z.int().min(0).max(50),
    revision: z.int().min(1).max(999),
    districtId: text,
    downlinkPoolId: text,
    downlinkMiBPerStrip: z.int().min(1).max(500),
    cloudPercent: z.int().min(0).max(100)
  }),
  keys: [["publicationId"], ["passId", "revision"]],
  valid: [
    {acquisitionMinute: 60, passId: "C4", knownMinute: 7, publicationId: "F2", stripCapacity: 4, revision: 1, districtId: "Tea", downlinkPoolId: "Blue", downlinkMiBPerStrip: 2, cloudPercent: 32},
    {acquisitionMinute: 58, passId: "C4", knownMinute: 10, publicationId: "F7", stripCapacity: 0, revision: 2, districtId: "Tea", downlinkPoolId: "Blue", downlinkMiBPerStrip: 2, cloudPercent: 41},
    {acquisitionMinute: 81, passId: "B1", knownMinute: 11, publicationId: "F8", stripCapacity: 2, revision: 1, districtId: "Corn", downlinkPoolId: "Gold", downlinkMiBPerStrip: 3, cloudPercent: 12}
  ],
  invalid: [{acquisitionMinute: 60, passId: "C4", knownMinute: 7, publicationId: "F2", stripCapacity: 4, revision: 1, districtId: "Tea", downlinkPoolId: "Blue", downlinkMiBPerStrip: 2, cloudPercent: 101}]
})

const requests = table({
  id: 'imagery/crop-request@1',
  title: 'Cooperative crop imagery requests',
  tags: ["crop imagery", "request", "cooperative", "district", "outstanding strips", "deadline", "points", "completion bonus"],
  claims: {
    publication: "Each publication has a unique identifier and an absolute minute when it became known",
    revisions: "Higher revision numbers replace lower ones for the same entity",
    entity: "Request identified by cooperative and local request code",
    coverage: "Agricultural district requested",
    demand: "Outstanding strips after this revision",
    deadline: "Latest acceptable acquisition minute on the absolute planning clock, inclusive",
    value: "Base points per strip before cloud adjustment",
    bonus: "Points awarded for completion"
  },
  schema: z.strictObject({
    outstandingStrips: z.int().min(0).max(50),
    localRequestId: text,
    knownMinute: z.int(),
    districtId: text,
    cooperativeId: text,
    publicationId: text,
    basePointsPerStrip: z.int().min(1).max(500),
    completionBonusPoints: z.int().min(0).max(500),
    deadlineMinute: z.int(),
    revision: z.int().min(1).max(999)
  }),
  keys: [["publicationId"], ["cooperativeId", "localRequestId", "revision"]],
  valid: [
    {outstandingStrips: 3, localRequestId: "01", knownMinute: 8, districtId: "Corn", cooperativeId: "North", publicationId: "A5", basePointsPerStrip: 12, completionBonusPoints: 9, deadlineMinute: 85, revision: 1},
    {outstandingStrips: 1, localRequestId: "01", knownMinute: 10, districtId: "Corn", cooperativeId: "North", publicationId: "A6", basePointsPerStrip: 13, completionBonusPoints: 0, deadlineMinute: 90, revision: 2},
    {outstandingStrips: 2, localRequestId: "02", knownMinute: 13, districtId: "Tea", cooperativeId: "Lake", publicationId: "A9", basePointsPerStrip: 12, completionBonusPoints: 5, deadlineMinute: 70, revision: 1}
  ],
  invalid: [{outstandingStrips: 3, localRequestId: "01", knownMinute: 8, districtId: "Corn", cooperativeId: "North", publicationId: "A5", basePointsPerStrip: 0, completionBonusPoints: 9, deadlineMinute: 85, revision: 1}]
})

const vouchers = table({
  id: 'imagery/downlink-voucher@1',
  title: 'Cooperative downlink vouchers',
  tags: ["voucher", "cooperative", "downlink pool", "grant", "cancellations", "MiB", "validity"],
  claims: {
    publication: "Each publication has a unique identifier and an absolute minute when it became known",
    revisions: "Higher revision numbers replace lower ones for the same entity",
    entity: "Voucher identified by cooperative, downlink pool and local voucher code",
    grant: "Replacement total granted in MiB before cancellations",
    cancellations: "Cumulative MiB cancelled to date on this voucher, restated at publication",
    validity: "Absolute minutes from the first valid minute inclusive to the first minute after expiry exclusive"
  },
  schema: z.strictObject({
    publicationId: text,
    validUntilMinuteExclusive: z.int(),
    knownMinute: z.int(),
    downlinkPoolId: text,
    grantedMiB: z.int().min(1).max(5000),
    cooperativeId: text,
    validFromMinute: z.int(),
    cancelledMiBToDate: z.int().min(0).max(5000),
    revision: z.int().min(1).max(999),
    localVoucherId: text
  }),
  keys: [["publicationId"], ["cooperativeId", "downlinkPoolId", "localVoucherId", "revision"]],
  valid: [
    {publicationId: "U1", validUntilMinuteExclusive: 80, knownMinute: 5, downlinkPoolId: "Blue", grantedMiB: 40, cooperativeId: "Lake", validFromMinute: 20, cancelledMiBToDate: 4, revision: 1, localVoucherId: "D4"},
    {publicationId: "U3", validUntilMinuteExclusive: 80, knownMinute: 9, downlinkPoolId: "Blue", grantedMiB: 40, cooperativeId: "Lake", validFromMinute: 20, cancelledMiBToDate: 11, revision: 2, localVoucherId: "D4"},
    {publicationId: "U9", validUntilMinuteExclusive: 95, knownMinute: 7, downlinkPoolId: "Gold", grantedMiB: 35, cooperativeId: "North", validFromMinute: 18, cancelledMiBToDate: 0, revision: 1, localVoucherId: "D4"}
  ],
  invalid: [{publicationId: "U1", validUntilMinuteExclusive: 80, knownMinute: 5, downlinkPoolId: "Blue", grantedMiB: 40, cooperativeId: "Lake", validFromMinute: 20, cancelledMiBToDate: -1, revision: 1, localVoucherId: "D4"}]
})

export const feeds = [
  bind({
    id: 'k07a3aaa49/export@1',
    tool: 'open_nodes',
    table: passes,
    claims: passes.claims,
    columns: {
      k051db83b7: "Scheduled acquisition minute on the absolute clock",
      k1978deebe: "Global pass code",
      k3e7ee401b: "Minute this revision became known on the absolute clock",
      k727dcb8c0: "Unique publication identifier",
      k75d2a3603: "Maximum whole strips available",
      k8489302ef: "Replacement revision number, higher takes precedence",
      k9398e7631: "Agricultural district code",
      k94dbb0665: "Downlink pool code",
      kaf23a7b93: "Downlink consumption in MiB for one strip",
      kdd64c60c6: "Forecast cloud coverage percentage"
    },
    map: {
      acquisitionMinute: "k051db83b7",
      passId: "k1978deebe",
      knownMinute: "k3e7ee401b",
      publicationId: "k727dcb8c0",
      stripCapacity: "k75d2a3603",
      revision: "k8489302ef",
      districtId: "k9398e7631",
      downlinkPoolId: "k94dbb0665",
      downlinkMiBPerStrip: "kaf23a7b93",
      cloudPercent: "kdd64c60c6"
    },
    samples: [
      {k051db83b7: 60, k1978deebe: "C4", k3e7ee401b: 7, k727dcb8c0: "F2", k75d2a3603: 4, k8489302ef: 1, k9398e7631: "Tea", k94dbb0665: "Blue", kaf23a7b93: 2, kdd64c60c6: 32},
      {k051db83b7: 58, k1978deebe: "C4", k3e7ee401b: 10, k727dcb8c0: "F7", k75d2a3603: 0, k8489302ef: 2, k9398e7631: "Tea", k94dbb0665: "Blue", kaf23a7b93: 2, kdd64c60c6: 41},
      {k051db83b7: 81, k1978deebe: "B1", k3e7ee401b: 11, k727dcb8c0: "F8", k75d2a3603: 2, k8489302ef: 1, k9398e7631: "Corn", k94dbb0665: "Gold", kaf23a7b93: 3, kdd64c60c6: 12}
    ]
  }),
  bind({
    id: 'k865b2e61b/export@1',
    tool: 'git_show',
    table: requests,
    claims: requests.claims,
    columns: {
      k35f55a5bc: "Strips outstanding following this revision",
      k387b845fc: "Local request code within this cooperative",
      k50700af3a: "Minute this revision became known on the absolute clock",
      k5cf12c8f2: "Agricultural district code",
      k6e00c93d6: "Cooperative code",
      kc18c22c67: "Unique publication identifier",
      ke09d25ebf: "Points per strip before cloud adjustment",
      ke1c07dfc3: "Completion bonus in points",
      kf8e11b6ef: "Latest acceptable acquisition minute",
      kfc97bcad5: "Replacement revision number, higher takes precedence"
    },
    map: {
      outstandingStrips: "k35f55a5bc",
      localRequestId: "k387b845fc",
      knownMinute: "k50700af3a",
      districtId: "k5cf12c8f2",
      cooperativeId: "k6e00c93d6",
      publicationId: "kc18c22c67",
      basePointsPerStrip: "ke09d25ebf",
      completionBonusPoints: "ke1c07dfc3",
      deadlineMinute: "kf8e11b6ef",
      revision: "kfc97bcad5"
    },
    samples: [
      {k35f55a5bc: 3, k387b845fc: "01", k50700af3a: 8, k5cf12c8f2: "Corn", k6e00c93d6: "North", kc18c22c67: "A5", ke09d25ebf: 12, ke1c07dfc3: 9, kf8e11b6ef: 85, kfc97bcad5: 1},
      {k35f55a5bc: 1, k387b845fc: "01", k50700af3a: 10, k5cf12c8f2: "Corn", k6e00c93d6: "North", kc18c22c67: "A6", ke09d25ebf: 13, ke1c07dfc3: 0, kf8e11b6ef: 90, kfc97bcad5: 2},
      {k35f55a5bc: 2, k387b845fc: "02", k50700af3a: 13, k5cf12c8f2: "Tea", k6e00c93d6: "Lake", kc18c22c67: "A9", ke09d25ebf: 12, ke1c07dfc3: 5, kf8e11b6ef: 70, kfc97bcad5: 1}
    ]
  }),
  bind({
    id: 'k45751b4c5/export@1',
    tool: 'read_query',
    table: vouchers,
    claims: vouchers.claims,
    columns: {
      k14f004466: "Unique publication identifier",
      k5b355f995: "First minute after expiry",
      k5f01ac6e3: "Minute this revision became known on the absolute clock",
      k62a77e64c: "Downlink pool code",
      k643056b31: "Granted MiB before cancellations",
      k745da6697: "Cooperative code",
      ka646f4203: "First minute of validity",
      kce5edc108: "Total MiB cancelled to date on this voucher",
      keae6136f7: "Replacement revision number, higher takes precedence",
      kec44aa0ab: "Voucher code local to a cooperative and downlink pool"
    },
    map: {
      publicationId: "k14f004466",
      validUntilMinuteExclusive: "k5b355f995",
      knownMinute: "k5f01ac6e3",
      downlinkPoolId: "k62a77e64c",
      grantedMiB: "k643056b31",
      cooperativeId: "k745da6697",
      validFromMinute: "ka646f4203",
      cancelledMiBToDate: "kce5edc108",
      revision: "keae6136f7",
      localVoucherId: "kec44aa0ab"
    },
    samples: [
      {k14f004466: "U1", k5b355f995: 80, k5f01ac6e3: 5, k62a77e64c: "Blue", k643056b31: 40, k745da6697: "Lake", ka646f4203: 20, kce5edc108: 4, keae6136f7: 1, kec44aa0ab: "D4"},
      {k14f004466: "U3", k5b355f995: 80, k5f01ac6e3: 9, k62a77e64c: "Blue", k643056b31: 40, k745da6697: "Lake", ka646f4203: 20, kce5edc108: 11, keae6136f7: 2, kec44aa0ab: "D4"},
      {k14f004466: "U9", k5b355f995: 95, k5f01ac6e3: 7, k62a77e64c: "Gold", k643056b31: 35, k745da6697: "North", ka646f4203: 18, kce5edc108: 0, keae6136f7: 1, kec44aa0ab: "D4"}
    ]
  })
]
