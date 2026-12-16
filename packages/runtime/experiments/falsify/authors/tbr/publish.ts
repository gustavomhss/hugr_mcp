import {table,bind,text,z} from './library.ts'
import {feeds as old} from './original.ts'

export const feeds = [
  bind({
    id: "k9ae15cb08/export@1",
    tool: "read_query",
    table: old[0].table,
    claims: old[0].table.claims,
    columns: {
      k1a8191205: "Global pass code",
      k1a8cea46c: "Unique publication identifier",
      k334930567: "Minute this revision became known on the absolute clock",
      k5c658f0d9: "Forecast cloud coverage percentage",
      k65e766118: "Scheduled acquisition minute on the absolute clock",
      k939874cc7: "Downlink pool code",
      kaeeada7bd: "Agricultural district code",
      kb01e2f065: "Maximum whole strips available",
      kbe247a1d1: "Replacement revision number, higher takes precedence",
      kfb3a0157a: "Downlink consumption in MiB for one strip"
    },
    map: {
      acquisitionMinute: "k65e766118",
      passId: "k1a8191205",
      knownMinute: "k334930567",
      publicationId: "k1a8cea46c",
      stripCapacity: "kb01e2f065",
      revision: "kbe247a1d1",
      districtId: "kaeeada7bd",
      downlinkPoolId: "k939874cc7",
      downlinkMiBPerStrip: "kfb3a0157a",
      cloudPercent: "k5c658f0d9"
    },
    samples: [
      {k65e766118: 60, k1a8191205: "C4", k334930567: 7, k1a8cea46c: "F2", kb01e2f065: 4, kbe247a1d1: 1, kaeeada7bd: "Tea", k939874cc7: "Blue", kfb3a0157a: 2, k5c658f0d9: 32},
      {k65e766118: 58, k1a8191205: "C4", k334930567: 10, k1a8cea46c: "F7", kb01e2f065: 0, kbe247a1d1: 2, kaeeada7bd: "Tea", k939874cc7: "Blue", kfb3a0157a: 2, k5c658f0d9: 41},
      {k65e766118: 81, k1a8191205: "B1", k334930567: 11, k1a8cea46c: "F8", kb01e2f065: 2, kbe247a1d1: 1, kaeeada7bd: "Corn", k939874cc7: "Gold", kfb3a0157a: 3, k5c658f0d9: 12}
    ]
  }),
  bind({
    id: "k1384700e4/export@1",
    tool: "open_nodes",
    table: old[1].table,
    claims: old[1].table.claims,
    columns: {
      k3d105821c: "Latest acceptable acquisition minute",
      k409905a28: "Agricultural district code",
      k48a8bcda4: "Replacement revision number, higher takes precedence",
      k492d9330e: "Unique publication identifier",
      k5881fb997: "Completion bonus in points",
      k7063e0a24: "Points per strip before cloud adjustment",
      k9608b9d0c: "Local request code within this cooperative",
      kb467b070c: "Cooperative code",
      kb50e35bfd: "Minute this revision became known on the absolute clock",
      kcb7e5ee84: "Strips outstanding following this revision"
    },
    map: {
      outstandingStrips: "kcb7e5ee84",
      localRequestId: "k9608b9d0c",
      knownMinute: "kb50e35bfd",
      districtId: "k409905a28",
      cooperativeId: "kb467b070c",
      publicationId: "k492d9330e",
      basePointsPerStrip: "k7063e0a24",
      completionBonusPoints: "k5881fb997",
      deadlineMinute: "k3d105821c",
      revision: "k48a8bcda4"
    },
    samples: [
      {kcb7e5ee84: 3, k9608b9d0c: "01", kb50e35bfd: 8, k409905a28: "Corn", kb467b070c: "North", k492d9330e: "A5", k7063e0a24: 12, k5881fb997: 9, k3d105821c: 85, k48a8bcda4: 1},
      {kcb7e5ee84: 1, k9608b9d0c: "01", kb50e35bfd: 10, k409905a28: "Corn", kb467b070c: "North", k492d9330e: "A6", k7063e0a24: 13, k5881fb997: 0, k3d105821c: 90, k48a8bcda4: 2},
      {kcb7e5ee84: 2, k9608b9d0c: "02", kb50e35bfd: 13, k409905a28: "Tea", kb467b070c: "Lake", k492d9330e: "A9", k7063e0a24: 12, k5881fb997: 5, k3d105821c: 70, k48a8bcda4: 1}
    ]
  }),
  bind({
    id: "kccb1aa611/export@1",
    tool: "read_text_file",
    table: old[2].table,
    claims: old[2].table.claims,
    columns: {
      k19b36a771: "Voucher code local to a cooperative and downlink pool",
      k2cac817bb: "Total MiB cancelled to date on this voucher",
      k3862fe9d7: "First minute of validity",
      k39c3047d1: "Downlink pool code",
      k3cf0cf430: "First minute after expiry",
      k562152aee: "Granted MiB before cancellations",
      k5b4ac2602: "Cooperative code",
      k8077eb546: "Minute this revision became known on the absolute clock",
      kb3e4cec49: "Replacement revision number, higher takes precedence",
      kfa31a5290: "Unique publication identifier"
    },
    map: {
      publicationId: "kfa31a5290",
      validUntilMinuteExclusive: "k3cf0cf430",
      knownMinute: "k8077eb546",
      downlinkPoolId: "k39c3047d1",
      grantedMiB: "k562152aee",
      cooperativeId: "k5b4ac2602",
      validFromMinute: "k3862fe9d7",
      cancelledMiBToDate: "k2cac817bb",
      revision: "kb3e4cec49",
      localVoucherId: "k19b36a771"
    },
    samples: [
      {kfa31a5290: "U1", k3cf0cf430: 80, k8077eb546: 5, k39c3047d1: "Blue", k562152aee: 40, k5b4ac2602: "Lake", k3862fe9d7: 20, k2cac817bb: 4, kb3e4cec49: 1, k19b36a771: "D4"},
      {kfa31a5290: "U3", k3cf0cf430: 80, k8077eb546: 9, k39c3047d1: "Blue", k562152aee: 40, k5b4ac2602: "Lake", k3862fe9d7: 20, k2cac817bb: 11, kb3e4cec49: 2, k19b36a771: "D4"},
      {kfa31a5290: "U9", k3cf0cf430: 95, k8077eb546: 7, k39c3047d1: "Gold", k562152aee: 35, k5b4ac2602: "North", k3862fe9d7: 18, k2cac817bb: 0, kb3e4cec49: 1, k19b36a771: "D4"}
    ]
  })
]
