import {table,bind,text,z} from './library.ts'

const roomOffers = table({
  id: "exams/slots@1",
  title: "Bookable exam room start slots",
  tags: ["exam","facilities","room availability","seating capacity","reader stations","start time"],
  claims: {
    grain: "One facilities notice per teaching site, local room, offered start minute and revision",
    replacement: "Higher revisions replace earlier offers for the same site, room and start",
    clock: "Publication, offered start and latest permitted finish are minutes from midnight",
    capacity: "Usable seats include functioning reader stations",
    retraction: "Zero usable seats retracts the offer"
  },
  schema: z.strictObject({
    latestFinishMinute: z.int().min(1).max(1440),
    workingReaderStations: z.int().min(0).max(999),
    publishedMinute: z.int().min(0).max(1439),
    roomLabel: text,
    noticeId: text,
    usableSeats: z.int().min(0).max(999),
    siteCode: text,
    startMinute: z.int().min(0).max(1439),
    revision: z.int().min(1).max(999)
  }),
  keys: [["noticeId"],["siteCode","roomLabel","startMinute","revision"]],
  valid: [
    {latestFinishMinute: 570, workingReaderStations: 4, publishedMinute: 330, roomLabel: "R5", noticeId: "Z1", usableSeats: 24, siteCode: "W", startMinute: 480, revision: 1},
    {latestFinishMinute: 660, workingReaderStations: 8, publishedMinute: 370, roomLabel: "T6", noticeId: "Z2", usableSeats: 30, siteCode: "S", startMinute: 530, revision: 3},
    {latestFinishMinute: 580, workingReaderStations: 0, publishedMinute: 395, roomLabel: "R5", noticeId: "Z3", usableSeats: 0, siteCode: "W", startMinute: 480, revision: 2}
  ],
  invalid: [
    {latestFinishMinute: 1441, workingReaderStations: 4, publishedMinute: 330, roomLabel: "R5", noticeId: "Z1", usableSeats: 24, siteCode: "W", startMinute: 480, revision: 1}
  ]
})

const examWindows = table({
  id: "exams/windows@1",
  title: "Authorized exam start windows",
  tags: ["exam","registrar","commencement","conflict group","priority","writing time","site"],
  claims: {
    grain: "One registrar notice per university exam and revision for one day",
    replacement: "Higher revisions replace earlier authorizations for the same exam",
    clock: "Publication and both start limits are minutes from midnight",
    window: "First and last allowed start minutes are inclusive",
    requirements: "Required teaching site and university conflict group apply to the exam",
    duration: "Standard writing time in minutes before extensions",
    priority: "Points per attending candidate, with zero revoking authorization"
  },
  schema: z.strictObject({
    examCode: text,
    requiredSiteCode: text,
    priorityPerCandidate: z.int().min(0).max(99),
    publishedMinute: z.int().min(0).max(1439),
    noticeId: text,
    revision: z.int().min(1).max(999),
    earliestStartMinute: z.int().min(0).max(1439),
    standardWritingMinutes: z.int().min(1).max(360),
    latestStartMinute: z.int().min(0).max(1439),
    conflictGroupCode: text
  }),
  keys: [["noticeId"],["examCode","revision"]],
  valid: [
    {examCode: "BIO", requiredSiteCode: "W", priorityPerCandidate: 4, publishedMinute: 380, noticeId: "X1", revision: 2, earliestStartMinute: 480, standardWritingMinutes: 60, latestStartMinute: 510, conflictGroupCode: "BIO1"},
    {examCode: "ART", requiredSiteCode: "S", priorityPerCandidate: 6, publishedMinute: 390, noticeId: "X2", revision: 3, earliestStartMinute: 520, standardWritingMinutes: 70, latestStartMinute: 540, conflictGroupCode: "ART2"},
    {examCode: "BIO", requiredSiteCode: "W", priorityPerCandidate: 3, publishedMinute: 200, noticeId: "X3", revision: 1, earliestStartMinute: 580, standardWritingMinutes: 45, latestStartMinute: 620, conflictGroupCode: "A"}
  ],
  invalid: [
    {examCode: "BIO", requiredSiteCode: "W", priorityPerCandidate: 4, publishedMinute: 380, noticeId: "X1", revision: 2, earliestStartMinute: 480, standardWritingMinutes: 0, latestStartMinute: 510, conflictGroupCode: "BIO1"}
  ]
})

const registrationBatches = table({
  id: "exams/registrations@1",
  title: "Exam registrations by candidate batch",
  tags: ["exam","registration","candidate batches","cancellations","reader stations","writing time extensions"],
  claims: {
    grain: "One registration snapshot per exam, exam-local batch and revision. Batches are disjoint within each exam.",
    replacement: "Higher revisions replace earlier snapshots for the same exam and batch",
    clock: "Publication time is in minutes from midnight",
    registrations: "Gross candidate count before cancellations",
    cancellations: "Cumulative count of candidates cancelled to date",
    station: "Every candidate in a batch requires the specified ordinary or reader station type",
    extension: "Approved extra writing time as a percentage of standard writing minutes"
  },
  schema: z.strictObject({
    publishedMinute: z.int().min(0).max(1439),
    batchCode: text,
    stationRequirement: z.enum(["ordinary","reader"]),
    noticeId: text,
    cumulativeCancellations: z.int().min(0).max(999),
    extraTimePercent: z.int().min(0).max(100),
    grossRegistrations: z.int().min(1).max(999),
    examCode: text,
    revision: z.int().min(1).max(999)
  }),
  keys: [["noticeId"],["examCode","batchCode","revision"]],
  valid: [
    {publishedMinute: 160, batchCode: "A", stationRequirement: "reader", noticeId: "Y1", cumulativeCancellations: 4, extraTimePercent: 20, grossRegistrations: 12, examCode: "BIO", revision: 1},
    {publishedMinute: 210, batchCode: "A", stationRequirement: "reader", noticeId: "Y2", cumulativeCancellations: 5, extraTimePercent: 25, grossRegistrations: 14, examCode: "BIO", revision: 2},
    {publishedMinute: 300, batchCode: "B", stationRequirement: "ordinary", noticeId: "Y3", cumulativeCancellations: 0, extraTimePercent: 0, grossRegistrations: 22, examCode: "ART", revision: 1}
  ],
  invalid: [
    {publishedMinute: 160, batchCode: "A", stationRequirement: "reader", noticeId: "Y1", cumulativeCancellations: 4, extraTimePercent: 101, grossRegistrations: 12, examCode: "BIO", revision: 1}
  ]
})

export const feeds = [
  bind({
    id: "k040cfed09/export@1",
    tool: "open_nodes",
    table: roomOffers,
    claims: roomOffers.claims,
    columns: {
      k2e559122a: "Final permitted exam finish minute",
      k3dfcd6624: "Count of functioning reader stations",
      k683904289: "Minute the notice became visible after midnight",
      k8ea69f91d: "Room label within site",
      k950b7c330: "Unique facilities notice identifier",
      kc13144f5b: "Usable seating capacity, zero for retraction",
      kc19e9edb7: "Teaching site code",
      kd9dab63d3: "Offered commencement minute",
      ke2b9e9720: "Replacement sequence number, increasing within the notice series"
    },
    map: {
      latestFinishMinute: "k2e559122a",
      workingReaderStations: "k3dfcd6624",
      publishedMinute: "k683904289",
      roomLabel: "k8ea69f91d",
      noticeId: "k950b7c330",
      usableSeats: "kc13144f5b",
      siteCode: "kc19e9edb7",
      startMinute: "kd9dab63d3",
      revision: "ke2b9e9720"
    },
    samples: [
      {k2e559122a: 570, k3dfcd6624: 4, k683904289: 330, k8ea69f91d: "R5", k950b7c330: "Z1", kc13144f5b: 24, kc19e9edb7: "W", kd9dab63d3: 480, ke2b9e9720: 1},
      {k2e559122a: 660, k3dfcd6624: 8, k683904289: 370, k8ea69f91d: "T6", k950b7c330: "Z2", kc13144f5b: 30, kc19e9edb7: "S", kd9dab63d3: 530, ke2b9e9720: 3},
      {k2e559122a: 580, k3dfcd6624: 0, k683904289: 395, k8ea69f91d: "R5", k950b7c330: "Z3", kc13144f5b: 0, kc19e9edb7: "W", kd9dab63d3: 480, ke2b9e9720: 2}
    ]
  }),
  bind({
    id: "k74101dca3/export@1",
    tool: "read_text_file",
    table: examWindows,
    claims: examWindows.claims,
    columns: {
      k03fbe7866: "University examination code",
      k1410d8d2b: "Required teaching site code",
      k17bb05c6d: "Priority points per attending candidate, zero for withdrawal",
      k491d7bd09: "Minute the notice became visible after midnight",
      k91cd631f2: "Unique registrar notice identifier",
      ka0920f832: "Replacement sequence number, increasing within the notice series",
      kb09ca9843: "First allowed commencement minute",
      kc0f6d2a8e: "Standard writing time in minutes",
      kcac199b53: "Last allowed commencement minute",
      kda3c870f7: "University conflict group code"
    },
    map: {
      examCode: "k03fbe7866",
      requiredSiteCode: "k1410d8d2b",
      priorityPerCandidate: "k17bb05c6d",
      publishedMinute: "k491d7bd09",
      noticeId: "k91cd631f2",
      revision: "ka0920f832",
      earliestStartMinute: "kb09ca9843",
      standardWritingMinutes: "kc0f6d2a8e",
      latestStartMinute: "kcac199b53",
      conflictGroupCode: "kda3c870f7"
    },
    samples: [
      {k03fbe7866: "BIO", k1410d8d2b: "W", k17bb05c6d: 4, k491d7bd09: 380, k91cd631f2: "X1", ka0920f832: 2, kb09ca9843: 480, kc0f6d2a8e: 60, kcac199b53: 510, kda3c870f7: "BIO1"},
      {k03fbe7866: "ART", k1410d8d2b: "S", k17bb05c6d: 6, k491d7bd09: 390, k91cd631f2: "X2", ka0920f832: 3, kb09ca9843: 520, kc0f6d2a8e: 70, kcac199b53: 540, kda3c870f7: "ART2"},
      {k03fbe7866: "BIO", k1410d8d2b: "W", k17bb05c6d: 3, k491d7bd09: 200, k91cd631f2: "X3", ka0920f832: 1, kb09ca9843: 580, kc0f6d2a8e: 45, kcac199b53: 620, kda3c870f7: "A"}
    ]
  }),
  bind({
    id: "k802b9b396/export@1",
    tool: "git_show",
    table: registrationBatches,
    claims: registrationBatches.claims,
    columns: {
      k06e60efd7: "Minute the notice became visible after midnight",
      k0c6b8d1d8: "Candidate batch code local to this examination",
      k1d01fe34b: "Station requirement shared by all members of this batch",
      k1fb437f59: "Unique registration notice identifier",
      k275cc746e: "Number of candidates cancelled to date",
      k730439b00: "Extra writing time as a percentage of standard minutes",
      kc4aa17f9f: "Total candidates before cancellations",
      kd275f7e46: "University examination code",
      kf88c371ed: "Replacement sequence number, increasing within the notice series"
    },
    map: {
      publishedMinute: "k06e60efd7",
      batchCode: "k0c6b8d1d8",
      stationRequirement: "k1d01fe34b",
      noticeId: "k1fb437f59",
      cumulativeCancellations: "k275cc746e",
      extraTimePercent: "k730439b00",
      grossRegistrations: "kc4aa17f9f",
      examCode: "kd275f7e46",
      revision: "kf88c371ed"
    },
    samples: [
      {k06e60efd7: 160, k0c6b8d1d8: "A", k1d01fe34b: "reader", k1fb437f59: "Y1", k275cc746e: 4, k730439b00: 20, kc4aa17f9f: 12, kd275f7e46: "BIO", kf88c371ed: 1},
      {k06e60efd7: 210, k0c6b8d1d8: "A", k1d01fe34b: "reader", k1fb437f59: "Y2", k275cc746e: 5, k730439b00: 25, kc4aa17f9f: 14, kd275f7e46: "BIO", kf88c371ed: 2},
      {k06e60efd7: 300, k0c6b8d1d8: "B", k1d01fe34b: "ordinary", k1fb437f59: "Y3", k275cc746e: 0, k730439b00: 0, kc4aa17f9f: 22, kd275f7e46: "ART", kf88c371ed: 1}
    ]
  })
]
