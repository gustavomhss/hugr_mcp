import {table,bind,text,z} from './library.ts'
import {feeds as old} from './original.ts'

export const feeds = [
  bind({
    id: "kbf656875e/export@1",
    tool: "read_query",
    table: old[0].table,
    claims: old[0].table.claims,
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
      workingReaderStations: "kf67972145",
      publishedMinute: "kfac147a22",
      roomLabel: "k9bea97a85",
      noticeId: "k900694449",
      usableSeats: "k5ad839b4b",
      siteCode: "k86fd8fd90",
      startMinute: "k984eb946a",
      revision: "k7dd83abb6"
    },
    samples: [
      {k3e8c75bd1: 570, kf67972145: 4, kfac147a22: 330, k9bea97a85: "R5", k900694449: "Z1", k5ad839b4b: 24, k86fd8fd90: "W", k984eb946a: 480, k7dd83abb6: 1},
      {k3e8c75bd1: 660, kf67972145: 8, kfac147a22: 370, k9bea97a85: "T6", k900694449: "Z2", k5ad839b4b: 30, k86fd8fd90: "S", k984eb946a: 530, k7dd83abb6: 3},
      {k3e8c75bd1: 580, kf67972145: 0, kfac147a22: 395, k9bea97a85: "R5", k900694449: "Z3", k5ad839b4b: 0, k86fd8fd90: "W", k984eb946a: 480, k7dd83abb6: 2}
    ]
  }),
  bind({
    id: "ka8423df85/export@1",
    tool: "git_show",
    table: old[1].table,
    claims: old[1].table.claims,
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
      examCode: "k6b4e3bded",
      requiredSiteCode: "kc39e65fc6",
      priorityPerCandidate: "k345609909",
      publishedMinute: "k8c63a07ac",
      noticeId: "kf38cd98a7",
      revision: "k525d66d30",
      earliestStartMinute: "k99148974e",
      standardWritingMinutes: "k97c113afb",
      latestStartMinute: "k0f1a16694",
      conflictGroupCode: "k4f9d5b83d"
    },
    samples: [
      {k6b4e3bded: "BIO", kc39e65fc6: "W", k345609909: 4, k8c63a07ac: 380, kf38cd98a7: "X1", k525d66d30: 2, k99148974e: 480, k97c113afb: 60, k0f1a16694: 510, k4f9d5b83d: "BIO1"},
      {k6b4e3bded: "ART", kc39e65fc6: "S", k345609909: 6, k8c63a07ac: 390, kf38cd98a7: "X2", k525d66d30: 3, k99148974e: 520, k97c113afb: 70, k0f1a16694: 540, k4f9d5b83d: "ART2"},
      {k6b4e3bded: "BIO", kc39e65fc6: "W", k345609909: 3, k8c63a07ac: 200, kf38cd98a7: "X3", k525d66d30: 1, k99148974e: 580, k97c113afb: 45, k0f1a16694: 620, k4f9d5b83d: "A"}
    ]
  }),
  bind({
    id: "ka6796797a/export@1",
    tool: "open_nodes",
    table: old[2].table,
    claims: old[2].table.claims,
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
      publishedMinute: "k8d5d55ba9",
      batchCode: "k236e281a3",
      stationRequirement: "kc5196b041",
      noticeId: "k0bf19dccb",
      cumulativeCancellations: "k4592972a7",
      extraTimePercent: "ke5b19f4de",
      grossRegistrations: "k76a076f3e",
      examCode: "ka3c6d695a",
      revision: "k913be3459"
    },
    samples: [
      {k8d5d55ba9: 160, k236e281a3: "A", kc5196b041: "reader", k0bf19dccb: "Y1", k4592972a7: 4, ke5b19f4de: 20, k76a076f3e: 12, ka3c6d695a: "BIO", k913be3459: 1},
      {k8d5d55ba9: 210, k236e281a3: "A", kc5196b041: "reader", k0bf19dccb: "Y2", k4592972a7: 5, ke5b19f4de: 25, k76a076f3e: 14, ka3c6d695a: "BIO", k913be3459: 2},
      {k8d5d55ba9: 300, k236e281a3: "B", kc5196b041: "ordinary", k0bf19dccb: "Y3", k4592972a7: 0, ke5b19f4de: 0, k76a076f3e: 22, ka3c6d695a: "ART", k913be3459: 1}
    ]
  })
]
