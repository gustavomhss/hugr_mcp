// Root-authored literal findings, frozen before reviewing the new validator.
// No analyzer or provider normalization function generated these expectations.
export const PAGERDUTY_GROUPING_ORACLES = [
  {
    "scenario": "configured",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "configured",
        "serviceId": "S1",
        "settingId": "T1",
        "strategy": "time",
        "windowSeconds": 600
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "time",
                  "services": [
                    "S1",
                    "S2"
                  ],
                  "config": {
                    "timeout": 600
                  }
                }
              ],
              "total": 1,
              "afterFingerprint": null,
              "beforeFingerprint": null
            }
          }
        },
        {
          "resource": "setting",
          "settingId": "T1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "T1",
              "type": "time",
              "services": [
                "S1",
                "S2"
              ],
              "config": {
                "timeout": 600
              }
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "until_resolved",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "until_resolved",
        "serviceId": "S1",
        "settingId": "T1",
        "strategy": "time"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "time",
                  "services": [
                    "S1"
                  ],
                  "config": {
                    "timeout": 0
                  }
                }
              ],
              "total": 1,
              "afterFingerprint": null,
              "beforeFingerprint": null
            }
          }
        },
        {
          "resource": "setting",
          "settingId": "T1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "T1",
              "type": "time",
              "services": [
                "S1"
              ],
              "config": {
                "timeout": 0
              }
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "strategy_only",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "strategy_only",
        "serviceId": "S1",
        "settingId": "T1",
        "strategy": "content_based"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "content_based",
                  "services": [
                    "S1",
                    "S2"
                  ]
                }
              ],
              "total": 1
            }
          }
        },
        {
          "resource": "setting",
          "settingId": "T1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "T1",
              "type": "content_based",
              "services": [
                "S1",
                "S2"
              ],
              "config": {}
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "absent",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "absent",
        "serviceId": "S1"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [],
              "total": 0,
              "afterFingerprint": null,
              "beforeFingerprint": null
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "missing_total",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "list_incomplete",
        "serviceId": "S1",
        "settingIds": [
          "T1"
        ],
        "reason": "coverage_unknown"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "time",
                  "services": [
                    "S1"
                  ],
                  "config": {
                    "timeout": 600
                  }
                }
              ],
              "afterFingerprint": null,
              "beforeFingerprint": null
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "null_total",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "list_incomplete",
        "serviceId": "S1",
        "settingIds": [
          "T1"
        ],
        "reason": "coverage_unknown"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "time",
                  "services": [
                    "S1"
                  ],
                  "config": {
                    "timeout": 600
                  }
                }
              ],
              "total": null,
              "afterFingerprint": null,
              "beforeFingerprint": null
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "late_page_failure",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "list_incomplete",
        "serviceId": "S1",
        "settingIds": [
          "T1"
        ],
        "reason": "access_denied"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "time",
                  "services": [
                    "S1"
                  ],
                  "config": {
                    "timeout": 600
                  }
                }
              ],
              "total": 2,
              "afterFingerprint": "6ee3a1c38c47796bd78634df8031ae5268a378fe3c7c4fd972fe0ad0316e0556",
              "beforeFingerprint": null
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 2,
          "requestedAfterFingerprint": "6ee3a1c38c47796bd78634df8031ae5268a378fe3c7c4fd972fe0ad0316e0556",
          "outcome": {
            "state": "access_denied"
          }
        }
      ]
    }
  },
  {
    "scenario": "detail_mismatch",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "detail_mismatch",
        "serviceId": "S1",
        "settingId": "T1"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "time",
                  "services": [
                    "S1",
                    "S2"
                  ],
                  "config": {
                    "timeout": 600
                  }
                }
              ],
              "total": 1,
              "afterFingerprint": null,
              "beforeFingerprint": null
            }
          }
        },
        {
          "resource": "setting",
          "settingId": "T1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "T2",
              "type": "time",
              "services": [
                "S1"
              ],
              "config": {
                "timeout": 600
              }
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "service_malformed",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "service_unavailable",
        "reason": "malformed"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "malformed"
          }
        }
      ]
    }
  },
  {
    "scenario": "service_mismatch",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "service_mismatch"
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S2",
              "name": "Checkout"
            }
          }
        }
      ]
    }
  },
  {
    "scenario": "multiple_settings",
    "findings": {
      "scope": {
        "id": "S1",
        "name": "Checkout"
      },
      "answer": {
        "state": "multiple_settings",
        "serviceId": "S1",
        "settingIds": [
          "T1",
          "T2"
        ]
      },
      "observations": [
        {
          "resource": "service",
          "serviceId": "S1",
          "outcome": {
            "state": "observed",
            "value": {
              "id": "S1",
              "name": "Checkout"
            }
          }
        },
        {
          "resource": "settings",
          "serviceId": "S1",
          "page": 1,
          "outcome": {
            "state": "observed",
            "value": {
              "alert_grouping_settings": [
                {
                  "id": "T1",
                  "type": "time",
                  "services": [
                    "S1"
                  ],
                  "config": {
                    "timeout": 600
                  }
                },
                {
                  "id": "T2",
                  "type": "intelligent",
                  "services": [
                    "S1"
                  ]
                }
              ],
              "total": 2,
              "afterFingerprint": null,
              "beforeFingerprint": null
            }
          }
        }
      ]
    }
  }
];
