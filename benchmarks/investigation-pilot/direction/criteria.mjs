// Hand-calculated witnesses. Never imported by the model driver.
export const expected={
  up:{
    author:{rows:{mica:[-9,141],lime:[-7,152],clay:[-10,150]},sum:26,excluded:7},
    reuse:{rows:{clay:[-10,150]},sum:10,excluded:9},
  },
  down:{
    author:{rows:{cobalt:[8,103],amber:[9,151]},sum:17,excluded:8},
    reuse:{rows:{mica:[8,141],dune:[11,155],amber:[9,151]},sum:28,excluded:7},
  },
};
export const unknown=['ash','mist'];

export const mirroredExpected={
  up:{
    author:{rows:{cobalt:[-8,103],amber:[-9,151]},sum:17,excluded:8},
    reuse:{rows:{mica:[-8,141],dune:[-11,155],amber:[-9,151]},sum:28,excluded:7},
  },
  down:{
    author:{rows:{mica:[9,141],lime:[7,152],clay:[10,150]},sum:26,excluded:7},
    reuse:{rows:{clay:[10,150]},sum:10,excluded:9},
  },
};
