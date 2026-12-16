import {table,bind,text,z} from './library.ts'

const roomSlots = table({
  id: "exams/slots@1",
  title: "Exam room slot offers",
  tags: ["exam","facilities","room","site","capacity","reader","availability","start","finish","retraction"],
  claims: {
    series: "One facilities notice per site, room within site, offered start minute and revision.",
    publication: "publishedMinute is the minute the notice became visible after midnight.",
    revision: "Each higher revision in a series replaces the previous notice.",
    clock: "Start and latest permitted finish are minutes from midnight.",
    capacity: "Usable seats include the functioning reader stations. Zero seats retract the offer."
  },
  schema: z.strictObject({
    latestFinishMinute: z.int().min(1).max(1440),
    usableSeats: z.int().min(0).max(999),
    revision: z.int().min(1).max(999),
    siteCode: text,
    noticeId: text,
    startMinute: z.int().min(0).max(1439),
    roomLabel: text,
    readerStations: z.int().min(0).max(999),
    publishedMinute: z.int().min(0).max(1439)
  }),
  keys: [["noticeId"],["siteCode","roomLabel","startMinute","revision"]],
  valid: [
    {"latestFinishMinute":580,"usableSeats":0,"revision":2,"siteCode":"W","noticeId":"Z3","startMinute":480,"roomLabel":"R5","readerStations":0,"publishedMinute":395},
    {"latestFinishMinute":660,"usableSeats":30,"revision":3,"siteCode":"S","noticeId":"Z2","startMinute":530,"roomLabel":"T6","readerStations":8,"publishedMinute":370},
    {"latestFinishMinute":570,"usableSeats":24,"revision":1,"siteCode":"W","noticeId":"Z1","startMinute":480,"roomLabel":"R5","readerStations":4,"publishedMinute":330}
  ],
  invalid: [
    {"latestFinishMinute":1441,"usableSeats":0,"revision":2,"siteCode":"W","noticeId":"Z3","startMinute":480,"roomLabel":"R5","readerStations":0,"publishedMinute":395}
  ]
})

const examWindows = table({
  id: "exams/windows@1",
  title: "Authorized exam start windows",
  tags: ["exam","registrar","site","authorization","start","window","conflict","priority","duration","withdrawal"],
  claims: {
    series: "One registrar notice per university exam code and revision for a single day.",
    publication: "publishedMinute is the minute the notice became visible after midnight.",
    revision: "Each higher revision in a series replaces the previous notice.",
    window: "Both start limits are inclusive minutes from midnight at the required teaching site.",
    duration: "Standard writing time in minutes before extensions.",
    priority: "Points per attending candidate. Zero priority revokes authorization.",
    conflict: "University conflict group code for the exam."
  },
  schema: z.strictObject({
    latestStartMinute: z.int().min(0).max(1439),
    priorityPointsPerAttendee: z.int().min(0).max(99),
    conflictGroupCode: text,
    revision: z.int().min(1).max(999),
    examCode: text,
    publishedMinute: z.int().min(0).max(1439),
    standardWritingMinutes: z.int().min(1).max(360),
    earliestStartMinute: z.int().min(0).max(1439),
    requiredSiteCode: text,
    noticeId: text
  }),
  keys: [["noticeId"],["examCode","revision"]],
  valid: [
    {"latestStartMinute":620,"priorityPointsPerAttendee":3,"conflictGroupCode":"A","revision":1,"examCode":"BIO","publishedMinute":200,"standardWritingMinutes":45,"earliestStartMinute":580,"requiredSiteCode":"W","noticeId":"X3"},
    {"latestStartMinute":540,"priorityPointsPerAttendee":6,"conflictGroupCode":"ART2","revision":3,"examCode":"ART","publishedMinute":390,"standardWritingMinutes":70,"earliestStartMinute":520,"requiredSiteCode":"S","noticeId":"X2"},
    {"latestStartMinute":510,"priorityPointsPerAttendee":4,"conflictGroupCode":"BIO1","revision":2,"examCode":"BIO","publishedMinute":380,"standardWritingMinutes":60,"earliestStartMinute":480,"requiredSiteCode":"W","noticeId":"X1"}
  ],
  invalid: [
    {"latestStartMinute":620,"priorityPointsPerAttendee":3,"conflictGroupCode":"A","revision":1,"examCode":"BIO","publishedMinute":200,"standardWritingMinutes":0,"earliestStartMinute":580,"requiredSiteCode":"W","noticeId":"X3"}
  ]
})

const batchRegistrations = table({
  id: "exams/registrations@1",
  title: "Exam candidate batch registrations",
  tags: ["exam","candidate","batch","registration","cancellation","reader","station","extension","extra time","snapshot"],
  claims: {
    series: "One registration snapshot per university exam, exam-local batch code and revision. Batches are disjoint.",
    publication: "publishedMinute is the minute the notice became visible after midnight.",
    revision: "Each higher revision in a series replaces the previous notice.",
    counts: "Gross registered candidates before cancellations and cumulative cancelled candidates to date.",
    station: "All members of a batch require the same station type, ordinary or reader.",
    extension: "Approved extra writing time as a percentage of standard writing minutes."
  },
  schema: z.strictObject({
    noticeId: text,
    batchCode: text,
    cumulativeCancellations: z.int().min(0).max(999),
    grossRegistrations: z.int().min(1).max(999),
    publishedMinute: z.int().min(0).max(1439),
    revision: z.int().min(1).max(999),
    examCode: text,
    stationRequirement: z.enum(["ordinary","reader"]),
    extraTimePercent: z.int().min(0).max(100)
  }),
  keys: [["noticeId"],["examCode","batchCode","revision"]],
  valid: [
    {"noticeId":"Y3","batchCode":"B","cumulativeCancellations":0,"grossRegistrations":22,"publishedMinute":300,"revision":1,"examCode":"ART","stationRequirement":"ordinary","extraTimePercent":0},
    {"noticeId":"Y2","batchCode":"A","cumulativeCancellations":5,"grossRegistrations":14,"publishedMinute":210,"revision":2,"examCode":"BIO","stationRequirement":"reader","extraTimePercent":25},
    {"noticeId":"Y1","batchCode":"A","cumulativeCancellations":4,"grossRegistrations":12,"publishedMinute":160,"revision":1,"examCode":"BIO","stationRequirement":"reader","extraTimePercent":20}
  ],
  invalid: [
    {"noticeId":"Y3","batchCode":"B","cumulativeCancellations":0,"grossRegistrations":22,"publishedMinute":300,"revision":1,"examCode":"ART","stationRequirement":"unspecified","extraTimePercent":0}
  ]
})

export const feeds = [
  bind({
    id: "kbf656875e/export@1",
    tool: "read_query",
    table: roomSlots,
    claims: roomSlots.claims,
    columns: {
      k3e8c75bd1: "Final permitted exam finish minute",
      k5ad839b4b: "Usable seating capacity, zero for retraction",
      k7dd83abb6: "Replacement sequence number, increasing within the notice series",
      k86fd8fd90: "Teaching site code",
      k900694449: "Unique facilities notice identifier",
      k984eb946a: "Offered commencement minute",
      k9bea97a85: "Room label within site",
      kf67972145: "Count of functioning reader stations",
      kfac147a22: "Minute the notice became visible after midnight"
    },
    map: {
      latestFinishMinute: "k3e8c75bd1",
      usableSeats: "k5ad839b4b",
      revision: "k7dd83abb6",
      siteCode: "k86fd8fd90",
      noticeId: "k900694449",
      startMinute: "k984eb946a",
      roomLabel: "k9bea97a85",
      readerStations: "kf67972145",
      publishedMinute: "kfac147a22"
    },
    samples: [
      {"k3e8c75bd1":580,"k5ad839b4b":0,"k7dd83abb6":2,"k86fd8fd90":"W","k900694449":"Z3","k984eb946a":480,"k9bea97a85":"R5","kf67972145":0,"kfac147a22":395},
      {"k3e8c75bd1":660,"k5ad839b4b":30,"k7dd83abb6":3,"k86fd8fd90":"S","k900694449":"Z2","k984eb946a":530,"k9bea97a85":"T6","kf67972145":8,"kfac147a22":370},
      {"k3e8c75bd1":570,"k5ad839b4b":24,"k7dd83abb6":1,"k86fd8fd90":"W","k900694449":"Z1","k984eb946a":480,"k9bea97a85":"R5","kf67972145":4,"kfac147a22":330}
    ]
  }),
  bind({
    id: "ka8423df85/export@1",
    tool: "git_show",
    table: examWindows,
    claims: examWindows.claims,
    columns: {
      k0f1a16694: "Last allowed commencement minute",
      k345609909: "Priority points per attending candidate, zero for withdrawal",
      k4f9d5b83d: "University conflict group code",
      k525d66d30: "Replacement sequence number, increasing within the notice series",
      k6b4e3bded: "University examination code",
      k8c63a07ac: "Minute the notice became visible after midnight",
      k97c113afb: "Standard writing time in minutes",
      k99148974e: "First allowed commencement minute",
      kc39e65fc6: "Required teaching site code",
      kf38cd98a7: "Unique registrar notice identifier"
    },
    map: {
      latestStartMinute: "k0f1a16694",
      priorityPointsPerAttendee: "k345609909",
      conflictGroupCode: "k4f9d5b83d",
      revision: "k525d66d30",
      examCode: "k6b4e3bded",
      publishedMinute: "k8c63a07ac",
      standardWritingMinutes: "k97c113afb",
      earliestStartMinute: "k99148974e",
      requiredSiteCode: "kc39e65fc6",
      noticeId: "kf38cd98a7"
    },
    samples: [
      {"k0f1a16694":620,"k345609909":3,"k4f9d5b83d":"A","k525d66d30":1,"k6b4e3bded":"BIO","k8c63a07ac":200,"k97c113afb":45,"k99148974e":580,"kc39e65fc6":"W","kf38cd98a7":"X3"},
      {"k0f1a16694":540,"k345609909":6,"k4f9d5b83d":"ART2","k525d66d30":3,"k6b4e3bded":"ART","k8c63a07ac":390,"k97c113afb":70,"k99148974e":520,"kc39e65fc6":"S","kf38cd98a7":"X2"},
      {"k0f1a16694":510,"k345609909":4,"k4f9d5b83d":"BIO1","k525d66d30":2,"k6b4e3bded":"BIO","k8c63a07ac":380,"k97c113afb":60,"k99148974e":480,"kc39e65fc6":"W","kf38cd98a7":"X1"}
    ]
  }),
  bind({
    id: "ka6796797a/export@1",
    tool: "open_nodes",
    table: batchRegistrations,
    claims: batchRegistrations.claims,
    columns: {
      k0bf19dccb: "Unique registration notice identifier",
      k236e281a3: "Candidate batch code local to this examination",
      k4592972a7: "Number of candidates cancelled to date",
      k76a076f3e: "Total candidates before cancellations",
      k8d5d55ba9: "Minute the notice became visible after midnight",
      k913be3459: "Replacement sequence number, increasing within the notice series",
      ka3c6d695a: "University examination code",
      kc5196b041: "Station requirement shared by all members of this batch",
      ke5b19f4de: "Extra writing time as a percentage of standard minutes"
    },
    map: {
      noticeId: "k0bf19dccb",
      batchCode: "k236e281a3",
      cumulativeCancellations: "k4592972a7",
      grossRegistrations: "k76a076f3e",
      publishedMinute: "k8d5d55ba9",
      revision: "k913be3459",
      examCode: "ka3c6d695a",
      stationRequirement: "kc5196b041",
      extraTimePercent: "ke5b19f4de"
    },
    samples: [
      {"k0bf19dccb":"Y3","k236e281a3":"B","k4592972a7":0,"k76a076f3e":22,"k8d5d55ba9":300,"k913be3459":1,"ka3c6d695a":"ART","kc5196b041":"ordinary","ke5b19f4de":0},
      {"k0bf19dccb":"Y2","k236e281a3":"A","k4592972a7":5,"k76a076f3e":14,"k8d5d55ba9":210,"k913be3459":2,"ka3c6d695a":"BIO","kc5196b041":"reader","ke5b19f4de":25},
      {"k0bf19dccb":"Y1","k236e281a3":"A","k4592972a7":4,"k76a076f3e":12,"k8d5d55ba9":160,"k913be3459":1,"ka3c6d695a":"BIO","kc5196b041":"reader","ke5b19f4de":20}
    ]
  })
]
