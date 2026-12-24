// COPY of freight-compare-backend/utils/chargeFormulas.js (the engine shippers are priced by), kept byte-for-byte below this line.
// priceLane.test.ts checks it against golden prices made by the backend; when the backend formulas change, regenerate
// the goldens (backend: node scripts/genPriceGoldens.mjs), copy this file again, and that test tells you if they still agree.
/**
 * Charge Formula Engine — Single Source of Truth
 *
 * All freight charge calculations live here. Both the UTSF path
 * (services/utsfService.js) and the MongoDB path (transportController.js)
 * import from this file — so any formula change propagates to both paths
 * automatically and formula drift is impossible.
 *
 * FORMULA NOTES (read before modifying):
 *
 *  effectiveBaseFreight = max(baseFreight, minCharges)
 *    minCharges is a FLOOR on base freight, not an additive fee.
 *
 *  fuelCharges = min(fuel% × effectiveBaseFreight, fuelMax)
 *    Fuel is calculated on the EFFECTIVE base freight (after the minCharges floor)
 *    so fuel% matches the "Base Freight" figure actually shown/billed.
 *    Example: rawBase=70, minCharges=180 → effectiveBase=180, fuel=10% → ₹18.
 *    fuelMax simulates a flat-rate pattern: fuel=100 + fuelMax=400 → always ₹400.
 *    NEVER remove the Math.min cap — vendors using the flat-rate pattern would be
 *    double-charged (100% of baseFreight) if the cap is removed.
 *
 *  rovCharges = rovVariable% × rovBase + rovFixed  (additive — both components always apply)
 *    rovBase depends on pr.rovCharges.basis:
 *      'invoice' → uses invoiceValue (declared goods value) — industry standard ROV
 *      'freight' → uses rawBaseFreight (default, backward-compatible)
 *    ROV is a MANDATORY carrier charge — it is always included regardless of user
 *    option selections. It is NOT gated on optKeys.
 *
 *  handlingCharges = handlingFixed + max(0, chargeableWeight - thresholdWeight) × handlingVariable%
 *
 * DATA FLOW:
 *
 *  priceRate config
 *       │
 *       ▼
 *  computeCharges(pr, baseFreight, chargeableWeight, optKeys, invoiceValue)
 *       │
 *       ├── effectiveBaseFreight = max(baseFreight, minCharges)
 *       ├── fuelCharges          = min(fuel% × baseFreight, fuelMax)
 *       ├── rovCharges           = rov% × rovBase + rovFixed  [additive, mandatory]
 *       ├── handlingCharges      = fixed + thresholdedWeight × var%
 *       ├── odaCharges           = max(matrix, generic)  [per_kg/per_shipment/distance/legacy]
 *       ├── optional charges     = only when optKeys contains the key
 *       └── totalCharges         = sum of all above
 */

/**
 * Coerce a value to a finite number, defaulting to 0.
 * Protects against string-typed DB values that would cause toFixed() crashes.
 * @param {*} v
 * @returns {number}
 */
export function n(v) {
  const num = Number(v);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Compute all freight charges for a single vendor quote.
 *
 * @param {Object} pr - priceRate config from DB or UTSF file
 * @param {number} baseFreight - unitPrice × chargeableWeight (raw, before minCharges floor)
 * @param {number} chargeableWeight - in kg
 * @param {Set<string>} optKeys - set of optional charge keys selected by the user
 *   (e.g. new Set(['cod', 'dacc', 'topay']))
 * @param {number} [invoiceValue=0] - declared goods value; used when rovBasis is 'invoice'
 * @param {number} [numBoxes=1] - number of boxes; used when handlingCharges.type is 'per_box'
 * @returns {{
 *   effectiveBaseFreight: number,
 *   fuelCharges: number,
 *   rovCharges: number,
 *   insuaranceCharges: number,
 *   handlingCharges: number,
 *   odaCharges: number,
 *   fmCharges: number,
 *   appointmentCharges: number,
 *   docketCharge: number,
 *   greenTax: number,
 *   daccCharges: number,
 *   miscCharges: number,
 *   hamaliCharges: number,
 *   osOwCharges: number,
 *   codCharges: number,
 *   topayCharges: number,
 *   chequeHandlingCharges: number,
 *   gstAmount: number,
 *   totalCharges: number,
 * }}
 */
export function computeCharges(pr, baseFreight, chargeableWeight, optKeys = new Set(), invoiceValue = 0, numBoxes = 1, distanceKm = 0) {
  // Computed first: any charge may be billed per kg (perKg), which needs the billable weight.
  // ── Apply minimum billable weight (Industry Standard) ────────────────────
  const minWeight = n(pr.minWeight);
  const minWeightApplied = minWeight > chargeableWeight;
  const finalWeight = Math.max(chargeableWeight, minWeight);

  // Recalculate raw base freight based on final weight
  const finalBaseFreight = baseFreight * (finalWeight / (chargeableWeight || 1));

  // ── Mandatory fixed charges ──────────────────────────────────────────────
  // docketCharges can be a flat scalar OR a slab array [{maxWeight, charge}].
  // Slabs are sorted ascending by maxWeight; the last slab has no maxWeight upper bound.
  let docketCharge;
  if (Array.isArray(pr.docketCharges) && pr.docketCharges.length > 0) {
    docketCharge = n(pr.docketCharges[pr.docketCharges.length - 1].charge); // default: last slab
    for (const slab of pr.docketCharges) {
      const maxW = slab.maxWeight != null ? slab.maxWeight : Infinity;
      if (chargeableWeight <= maxW) {
        docketCharge = n(slab.charge);
        break;
      }
    }
  } else if (typeof pr.docketCharges === 'object' && pr.docketCharges !== null) {
    docketCharge = _computeVarFixed(pr.docketCharges, baseFreight, finalWeight);
  } else {
    docketCharge = n(pr.docketCharges);
  }
  const miscCharges = (typeof pr.miscellanousCharges === 'object' && pr.miscellanousCharges !== null)
    ? _perKgOr(pr.miscellanousCharges, finalWeight, () => n(pr.miscellanousCharges.fixed) || n(pr.miscellanousCharges.variable) || 0)
    : (n(pr.miscellanousCharges) || n(pr.miscCharges));
  const hamaliCharges = typeof pr.hamaliCharges === 'object' && pr.hamaliCharges !== null
    ? _perKgOr(pr.hamaliCharges, finalWeight, () => (n(pr.hamaliCharges.fixed) > 0 ? n(pr.hamaliCharges.fixed) : (n(pr.hamaliCharges.variable) > 0 ? (n(pr.hamaliCharges.variable) / 100) * baseFreight : 0)))
    : n(pr.hamaliCharges);

  // ── OS/OW charges (Oversize/Overweight — auto-applied by weight band) ─────
  // Schema: { type:'weight_band', bands:[{minKg, maxKg, charge}, ..., {minKg, maxKg:null, charge}] }
  // Applied per shipment when chargeableWeight falls in a non-zero band.
  let osOwCharges = 0;
  const osOwConfig = pr.osOwCharges;
  if (osOwConfig && osOwConfig.type === 'weight_band' && Array.isArray(osOwConfig.bands)) {
    for (const band of osOwConfig.bands) {
      const maxKg = band.maxKg ?? Infinity;
      if (chargeableWeight >= band.minKg && chargeableWeight < maxKg) {
        osOwCharges = n(band.charge);
        break;
      }
    }
  }

  // ── Single piece charges (per-piece weight surcharge) ────────────────────
  // Schema: { type:'per_piece_weight_band', bands:[{minKg, maxKg, chargePerPiece}, ...] }
  // Applies chargePerPiece × numBoxes when avg piece weight (total/numBoxes) falls in band.
  let singlePieceCharges = 0;
  const spcConfig = pr.singlePieceCharges;
  if (spcConfig && spcConfig.type === 'per_piece_weight_band' && Array.isArray(spcConfig.bands)) {
    const avgPieceWeight = chargeableWeight / (numBoxes || 1);
    for (const band of spcConfig.bands) {
      const maxKg = band.maxKg ?? Infinity;
      if (avgPieceWeight >= band.minKg && avgPieceWeight < maxKg) {
        singlePieceCharges = n(band.chargePerPiece) * (numBoxes || 1);
        break;
      }
    }
  }

  // ── DOD charges (Delivery on Demand — mandatory fixed) ───────────────────
  const dodCharges = n(pr.dodCharges);

  // ── Optional charges (only when user selected them) ──────────────────────
  const daccCharges = optKeys.has('dacc')
    ? (typeof pr.daccCharges === 'object' && pr.daccCharges !== null
      ? _perKgOr(pr.daccCharges, finalWeight, () => (n(pr.daccCharges.fixed) > 0 ? n(pr.daccCharges.fixed) : (n(pr.daccCharges.variable) > 0 ? (n(pr.daccCharges.variable) / 100) * baseFreight : 0)))
      : n(pr.daccCharges))
    : 0;
  // Opt-in basis 'invoice': "COD 1% of invoice value, minimum Rs 100" is charged on the goods value, not the freight. Absent = freight, as before.
  const onBase = (c) => (c?.basis === 'invoice' && invoiceValue > 0 ? invoiceValue : baseFreight);
  const codCharges = optKeys.has('cod') ? _computeVarFixed(pr.codCharges, onBase(pr.codCharges), finalWeight) : 0;
  const topayCharges = optKeys.has('topay') ? _computeVarFixed(pr.topayCharges, onBase(pr.topayCharges), finalWeight) : 0;
  const chequeHandlingCharges = optKeys.has('chequehandling') ? n(pr.chequeHandlingCharges) : 0;

  // ── minCharges: floor on base freight (NOT additive) ─────────────────────
  const minCharges = (typeof pr.minCharges === 'object' && pr.minCharges !== null)
    ? _computeVarFixed(pr.minCharges, baseFreight, finalWeight)
    : n(pr.minCharges);
  const effectiveBaseFreight = Math.max(finalBaseFreight, minCharges);

  // ── greenTax (cautious handling for objects) ───────────────────────────────
  let greenTax = 0;
  if (typeof pr.greenTax === 'object' && pr.greenTax !== null) {
    const gtFixed = n(pr.greenTax.f !== undefined ? pr.greenTax.f : (pr.greenTax.fixed ?? pr.greenTax.fixedAmount));
    const gtVar = n(pr.greenTax.v !== undefined ? pr.greenTax.v : (pr.greenTax.variable ?? pr.greenTax.variableRange));
    // Treat 'fixed' as flat, 'variable' as per-kg multiplier
    greenTax = gtFixed + (gtVar * finalWeight) + n(pr.greenTax.perKg) * finalWeight;
  } else {
    greenTax = n(pr.greenTax);
  }

  // ── Fuel surcharge ────────────────────────────────────────────────────────
  // Calculated on the effective (post-minCharges-floor) base freight — this is
  // the "Base Freight" amount actually shown/billed, so fuel% × that figure
  // matches what's displayed (e.g. 10% of ₹180 = ₹18, not 10% of a hidden
  // pre-floor figure).
  const fuelRaw = (typeof pr.fuel === 'object' && pr.fuel !== null)
    ? _computeVarFixed(pr.fuel, effectiveBaseFreight)
    : (n(pr.fuel) / 100) * effectiveBaseFreight;
  const fuelCharges = Math.min(fuelRaw, Number(pr.fuelMax) || Infinity);

  // ── ROV (Risk on Value) — MANDATORY, not user-gated ──────────────────────
  // Formula: rovFixed + rovVariable% × rovBase  (additive — both components always apply)
  // rovBase:  use invoiceValue when provided and basis is not explicitly 'freight',
  //           because ROV covers the declared goods value, not the freight cost.
  //           Falls back to finalBaseFreight only when no invoice value is known.
  const rovConfig = pr.rovCharges || {};
  const rovBasis = rovConfig.basis || 'freight';
  const rovBase = (rovBasis !== 'freight' && invoiceValue > 0) ? invoiceValue : finalBaseFreight;
  // Opt-in: rovCharges.combine === 'max' bills "minimum Rs F or V% of value, whichever is higher" instead of V% + F.
  // Absent on every existing carrier, so their ROV is unchanged.
  const rovCharges = _computeVarFixed(rovConfig, rovBase, finalWeight, rovConfig.combine !== 'max');

  // ── Insurance (mandatory) ─────────────────────────────────────────────────
  // Note: field name 'insuaranceCharges' is a permanent typo in the DB schema.
  const insuranceConfig = pr.insuaranceCharges || pr.insuranceCharges || {};
  const insuranceBasis = insuranceConfig.basis || 'freight';
  const insuranceBase = (insuranceBasis === 'invoice' && invoiceValue > 0) ? invoiceValue : finalBaseFreight;
  const insuaranceCharges = _computeVarFixed(insuranceConfig, insuranceBase, finalWeight);

  // ── Handling charges ──────────────────────────────────────────────────────
  const handlingConfig = pr.handlingCharges || {};
  const handlingType = handlingConfig.type || 'legacy';
  let handlingCharges;
  if (handlingType === 'per_box') {
    // per_box: max(perBox × numBoxes, minimum)
    const perBox = n(handlingConfig.perBox);
    const minAmt = n(handlingConfig.minimum);
    handlingCharges = (perBox === 0 && minAmt === 0) ? 0 : Math.max(perBox * (numBoxes || 1), minAmt);
  } else if (handlingType === 'per_kg_minimum') {
    // per_kg_minimum: max(perKg × weight, minimum)
    // Optional thresholdWeight: only applies when chargeableWeight >= threshold (e.g. DP World: >=400kg)
    const perKg = n(handlingConfig.perKg);
    const minAmt = n(handlingConfig.minimum);
    const thresholdWeight = n(handlingConfig.thresholdWeight);
    if (thresholdWeight > 0 && finalWeight < thresholdWeight) {
      handlingCharges = 0;
    } else {
      handlingCharges = (perKg === 0 && minAmt === 0) ? 0 : Math.max(perKg * finalWeight, minAmt);
    }
  } else {
    // legacy / percentage_freight: fixed + thresholdedWeight × variable%
    const handlingFixed = handlingConfig.f !== undefined ? handlingConfig.f : n(handlingConfig.fixed ?? handlingConfig.fixedAmount);
    const handlingVariable = handlingConfig.v !== undefined ? handlingConfig.v : n(handlingConfig.variable ?? handlingConfig.variableRange);
    const thresholdWeight = n(handlingConfig.thresholdWeight || handlingConfig.threshholdweight);
    const handlingWeight = Math.max(0, finalWeight - thresholdWeight);
    handlingCharges = n(handlingFixed) + (handlingWeight * n(handlingVariable) / 100);
  }

  // ── FM / Appointment charges (mandatory) ─────────────────────────────────
  const fmCharges = _computeVarFixed(pr.fmCharges, finalBaseFreight, finalWeight);
  const appointmentCharges = 0; // reserved, always 0 for now

  // ── ODA charges (auto-detected, only when destination is ODA) ────────────
  // Caller is responsible for passing pr with odaCharges only if dest is ODA.
  //
  // Both odaMatrix and odaCharges are evaluated and the higher of the two is used
  // ('max' mode, default). Set pr.odaCombineMode='sum' for additive vendors.
  // Within a single config, billingType:'per_kg' means variable is Rs/kg (not %).
  // The matrix result and generic result are always combined — neither overrides the other.
  let odaCharges = 0;
  if (optKeys.has('oda')) {
    const evaluateOdaConfig = (odaConfig) => {
      if (!odaConfig || typeof odaConfig !== 'object' || Object.keys(odaConfig).length === 0) return 0;
      let charge = 0;
      const odaType = odaConfig.type || '';
      const odaMode = odaConfig.mode || 'legacy';
      const odaThresh = n(odaConfig.thresholdWeight);

      if (odaType === 'per_shipment' || odaConfig.billingType === 'per_shipment') {
        charge = (odaConfig.fixedAmount !== undefined ? n(odaConfig.fixedAmount) : n(odaConfig.fixed ?? odaConfig.f)) || 
                 (odaConfig.variableRange !== undefined ? n(odaConfig.variableRange) : n(odaConfig.variable ?? odaConfig.v));
      } else if (
        odaType === 'distance_weight_matrix' ||
        odaMode === 'distance_weight_matrix' ||
        odaConfig.billingType === 'distance_weight_matrix' ||
        (odaConfig.matrix && (odaConfig.matrix[0]?.minKm !== undefined || odaConfig.matrix[0]?.minDist !== undefined || odaConfig.matrix[0]?.bands !== undefined))
      ) {
        const matrix = odaConfig.matrix || [];
        const distKm = Number(distanceKm) || n(odaConfig._distanceKm);
        for (const distRow of matrix) {
          const maxKm = distRow.maxKm ?? distRow.maxDist ?? Infinity;
          const minKm = distRow.minKm ?? distRow.minDist ?? 0;
          if (distKm >= minKm && distKm < maxKm) {
            const bands = distRow.bands || distRow.matrix || [];
            for (const band of bands) {
              const maxKg = band.maxKg ?? band.maxWeight ?? Infinity;
              const minKg = band.minKg ?? band.minWeight ?? 0;
              if (finalWeight >= minKg && finalWeight < maxKg) {
                const rateVal = band.perKg !== undefined ? band.perKg : (band.charge !== undefined ? band.charge : band.rate);
                charge = band.perKg !== undefined ? n(band.perKg) * finalWeight : n(rateVal);
                break;
              }
            }
            break;
          }
        }
        const matrixMin = n(odaConfig.minimum);
        if (matrixMin > 0) charge = Math.max(charge, matrixMin);
      } else if (odaType === 'weight_band' || (odaConfig.bands && odaConfig.bands.length > 0) || (Array.isArray(odaConfig.matrix) && odaConfig.matrix.length > 0 && !odaConfig.matrix[0]?.bands)) {
        if (odaConfig.bands) {
          for (const b of odaConfig.bands) {
            if (finalWeight >= n(b.minKg) && finalWeight < (b.maxKg ?? Infinity)) {
              const minimum = n(b.minimum);
              if (b.perKg !== undefined) {
                const perKg = n(b.perKg);
                charge = (perKg === 0 && minimum === 0) ? 0 : Math.max(perKg * finalWeight, minimum);
              } else {
                charge = Math.max(n(b.charge), minimum);
              }
              break;
            }
          }
        } else {
          for (const s of (odaConfig.matrix || [])) {
            if (finalWeight >= n(s.minWeight) && finalWeight < (s.maxWeight ?? Infinity)) {
              charge = n(s.rate) * finalWeight + n(s.fixedSurcharge);
              break;
            }
          }
        }
      } else if (odaType === 'per_kg_minimum') {
        const perKg = n(odaConfig.perKg);
        const minAmt = n(odaConfig.minimum);
        charge = (perKg === 0 && minAmt === 0) ? 0 : Math.max(perKg * finalWeight, minAmt);
      } else if (odaConfig.billingType === 'per_kg_excess') {
        // per_kg_excess (AddVendor "+Extra" UI type): fixedAmount is a flat base charge
        // that already covers weight up to thresholdWeight; variableRange/KG applies only
        // to weight beyond that. e.g. base 500 + threshold 500kg + rate 1 → 512kg = 512.
        // Deliberately keyed on billingType (not odaMode) so it can't collide with the
        // generic Fixed/Variable toggle, which also writes into odaConfig.mode.
        const odaFixed = n(odaConfig.fixedAmount);
        const odaVariable = n(odaConfig.variableRange);
        charge = odaFixed + Math.max(0, finalWeight - odaThresh) * odaVariable;
      } else if (odaMode === 'switch') {
        const odaFixed = odaConfig.fixedAmount !== undefined ? n(odaConfig.fixedAmount) : n(odaConfig.fixed ?? odaConfig.f);
        const odaVariable = odaConfig.variableRange !== undefined ? n(odaConfig.variableRange) : n(odaConfig.variable ?? odaConfig.v);
        charge = finalWeight > odaThresh ? odaVariable * finalWeight : n(odaFixed);
      } else if (odaMode === 'excess') {
        const odaFixed = odaConfig.fixedAmount !== undefined ? n(odaConfig.fixedAmount) : n(odaConfig.fixed ?? odaConfig.f);
        const odaVariable = odaConfig.variableRange !== undefined ? n(odaConfig.variableRange) : n(odaConfig.variable ?? odaConfig.v);
        charge = n(odaFixed) + Math.max(0, finalWeight - odaThresh) * odaVariable;
      } else {
        // legacy: max(flat, variable-based)
        // billingType:'per_kg' → variable is Rs/kg (not a percentage, do NOT ÷100)
        const odaFixed = odaConfig.fixedAmount !== undefined ? n(odaConfig.fixedAmount) : n(odaConfig.fixed ?? odaConfig.f);
        let odaVariable = odaConfig.variableRange !== undefined ? n(odaConfig.variableRange) : n(odaConfig.variable ?? odaConfig.v);
        
        // If frontend saved per_kg value in fixedAmount due to mode==='FIXED'
        if (odaConfig.billingType === 'per_kg' && odaVariable === 0 && n(odaConfig.fixedAmount) > 0) {
          odaVariable = n(odaConfig.fixedAmount);
        }

        const variableCharge = (odaConfig.billingType === 'per_kg' || odaConfig.type === 'per_kg_rate')
          ? n(odaVariable) * finalWeight
          : (finalWeight * n(odaVariable) / 100);
        charge = Math.max(n(odaFixed), variableCharge);
      }

      // Safety net: the Edit/Add Vendor ODA editor stashes a billing-type's
      // value into _draftValues whenever the dropdown is switched away from
      // it (so it can be restored if the user switches back). If the active
      // billingType was left with no value — e.g. the dropdown ended up on a
      // different tab than the one the user actually filled in — the entered
      // amount is still sitting in _draftValues, just not the one currently
      // selected. Recover it here rather than silently pricing ODA at ₹0.
      // Only fires when there's exactly one non-zero draft — with more than
      // one we can't tell which the user meant, so we leave charge as-is
      // rather than guess.
      if (charge === 0 && odaConfig._draftValues && typeof odaConfig._draftValues === 'object') {
        const nonZeroDrafts = Object.entries(odaConfig._draftValues).filter(([, v]) => {
          if (v && typeof v === 'object') return n(v.perKg) > 0 || n(v.minimum) > 0;
          return n(v) > 0;
        });
        if (nonZeroDrafts.length === 1) {
          const [draftType, draftVal] = nonZeroDrafts[0];
          if (draftType === 'per_kg_minimum' && draftVal && typeof draftVal === 'object') {
            const perKg = n(draftVal.perKg);
            const minimum = n(draftVal.minimum);
            charge = Math.max(perKg * finalWeight, minimum);
          } else if (draftType === 'per_kg') {
            charge = n(draftVal) * finalWeight;
          } else if (draftType === 'per_shipment' || draftType === 'negotiable') {
            charge = n(draftVal);
          }
        }
      }

      return charge;
    };

    // Evaluate both sources; take whichever gives the higher charge (or sum if explicitly requested).
    // Generic odaCharges acts as a floor/fallback when the matrix returns 0 or is absent.
    const matrixCharge  = evaluateOdaConfig(pr.odaMatrix);
    const genericCharge = evaluateOdaConfig(pr.odaCharges);
    const combineMode = pr.odaCombineMode || pr.odaCharges?.combine || pr.odaMatrix?.combine || 'max';
    odaCharges = combineMode === 'sum'
      ? matrixCharge + genericCharge
      : Math.max(matrixCharge, genericCharge);
    if (pr._pickupOda) odaCharges += evaluateOdaConfig(pr._pickupOda); // remote at pickup, billed on top of remote at delivery (odaPlan)
  }

  // ── Total (before GST) ────────────────────────────────────────────────────
  const subtotalBeforeGst = parseFloat((
    effectiveBaseFreight +
    docketCharge +
    greenTax +
    daccCharges +
    miscCharges +
    fuelCharges +
    rovCharges +
    insuaranceCharges +
    odaCharges +
    handlingCharges +
    fmCharges +
    appointmentCharges +
    codCharges +
    topayCharges +
    hamaliCharges +
    osOwCharges +
    singlePieceCharges +
    dodCharges +
    chequeHandlingCharges
  ).toFixed(2));

  // ── GST (only when transporter has gst field set > 0) ────────────────────
  // Add Vendor saves `gst`; the transporter portal saves `gstPct` ({ variable } = % or a plain number).
  const gstPercent = n(pr.gst) || (typeof pr.gstPct === 'object' && pr.gstPct !== null ? n(pr.gstPct.variable) : n(pr.gstPct));
  // In whole paise so an exact half paisa rounds up (18% of 613.75 = 110.475 -> 110.48; float maths gave 110.47).
  const gstAmount = gstPercent > 0 ? Math.round(Math.round(subtotalBeforeGst * 100) * gstPercent / 100) / 100 : 0;
  const totalCharges = parseFloat((subtotalBeforeGst + gstAmount).toFixed(2));

  return {
    effectiveBaseFreight: parseFloat(effectiveBaseFreight.toFixed(2)),
    finalBaseFreight: parseFloat(finalBaseFreight.toFixed(2)),
    finalWeight: parseFloat(finalWeight.toFixed(2)),
    minWeightApplied,
    minWeight,
    fuelCharges: parseFloat(fuelCharges.toFixed(2)),
    rovCharges: parseFloat(rovCharges.toFixed(2)),
    insuaranceCharges: parseFloat(insuaranceCharges.toFixed(2)),
    handlingCharges: parseFloat(handlingCharges.toFixed(2)),
    odaCharges: parseFloat(odaCharges.toFixed(2)),
    fmCharges: parseFloat(fmCharges.toFixed(2)),
    appointmentCharges,
    docketCharge: parseFloat(docketCharge.toFixed(2)),
    greenTax: parseFloat(greenTax.toFixed(2)),
    daccCharges: parseFloat(daccCharges.toFixed(2)),
    miscCharges: parseFloat(miscCharges.toFixed(2)),
    hamaliCharges: parseFloat(hamaliCharges.toFixed(2)),
    osOwCharges: parseFloat(osOwCharges.toFixed(2)),
    singlePieceCharges: parseFloat(singlePieceCharges.toFixed(2)),
    dodCharges: parseFloat(dodCharges.toFixed(2)),
    codCharges: parseFloat(codCharges.toFixed(2)),
    topayCharges: parseFloat(topayCharges.toFixed(2)),
    chequeHandlingCharges: parseFloat(chequeHandlingCharges.toFixed(2)),
    gstAmount,
    subtotalBeforeGst,
    totalCharges,
  };
}

/**
 * Compute a charge as max(variable% × base, fixed).
 * Also handles perKg mode: max(perKg × weight, fixed).
 * Supports both {v, f} and {variable, fixed} naming conventions.
 * @param {Object|null|undefined} config
 * @param {number} base - the base amount to apply the percentage to
 * @param {number} [weight=0] - chargeable weight in kg; used only when config.perKg is set
 * @returns {number}
 */
/** Per-kg billing for charges with their own fixed/% rule: max(perKg × weight, fixed) when perKg is set, else `otherwise()`. */
function _perKgOr(config, weight, otherwise) {
  if (n(config?.perKg) > 0) return Math.max(n(config.perKg) * n(weight), n(config.fixed ?? config.f));
  return otherwise();
}

function _computeVarFixed(config, base, weight, additive = false) {
  if (!config) return 0;
  // Per-kg mode: used for ROV/insurance charges quoted as "Rs X per kg"
  if (config.perKg !== undefined && config.perKg > 0) {
    const fixed = config.f !== undefined ? config.f : n(config.fixed ?? config.fixedAmount);
    return Math.max(n(config.perKg) * n(weight || 0), n(fixed));
  }
  const variable = config.v !== undefined ? config.v : n(config.variable ?? config.variableRange);
  const fixed = config.f !== undefined ? config.f : n(config.fixed ?? config.fixedAmount);
  if (additive) {
    // Additive: both variable% and flat fixed always applied together
    return (n(variable) / 100) * base + n(fixed);
  }
  return Math.max((n(variable) / 100) * base, n(fixed));
}

/** GST % of a priceRate, resolved the same way computeCharges does (Add Vendor `gst`, portal `gstPct`). */
export function gstPercentOf(pr) {
  if (!pr) return 0;
  return n(pr.gst) || (typeof pr.gstPct === 'object' && pr.gstPct !== null ? n(pr.gstPct.variable) : n(pr.gstPct));
}

/** The longest side of any box, in cm; `single` is the one-box form ({ length, width, height }). */
export const longestSideCm = (boxes, single = {}) => Math.max(0, ...(Array.isArray(boxes) && boxes.length ? boxes : [single])
  .flatMap((b) => [n(b?.length), n(b?.width), n(b?.height)]));

/**
 * A carrier's own extra charges (priceRate.surcharges[]), e.g. Skyline "mall delivery min 1200 or 2/kg".
 *
 *   formula  PCT_OF_BASE | PCT_OF_SUBTOTAL | FLAT | PER_KG | MAX_FLAT_PKG (max(value, value2 x kg)) | PER_BOX (value x boxes)
 *
 * Legacy entries (no `optional` / `taxable`) add exactly what they always did. Two opt-in flags, so no existing
 * carrier changes:
 *   optional: true  + key  -> billed only when the shipper ticked that key (optKeys); otherwise reported in `available`
 *   taxable:  true         -> the carrier's GST % is added on top (legacy entries are added after GST, untaxed)
 *   minSideCm: n           -> billed only when a box has a side longer than n cm (odd size); not billed when sizes are unknown
 *
 * @returns {{ total: number, lines: {key,name,amount}[], available: {key,name,amount}[] }}
 */
export function computeSurchargeLines(surcharges, { baseFreight = 0, chargeableWeight = 0, standardSubtotal = 0, numBoxes = 1, optKeys = new Set(), gstPercent = 0, longestSideCm = 0 } = {}) {
  const out = { total: 0, lines: [], available: [] };
  if (!Array.isArray(surcharges) || !surcharges.length) return out;
  const list = surcharges.filter((s) => s && s.enabled !== false).sort((a, b) => (a.order || 99) - (b.order || 99));
  for (const s of list) {
    if (n(s.minSideCm) > 0 && !(longestSideCm > n(s.minSideCm))) continue;
    const v = n(s.value);
    const v2 = n(s.value2);
    let amount;
    switch (s.formula) {
      case 'PCT_OF_BASE': amount = (v / 100) * baseFreight; break;
      case 'PCT_OF_SUBTOTAL': amount = (v / 100) * standardSubtotal; break;
      case 'FLAT': amount = v; break;
      case 'PER_KG': amount = v * chargeableWeight; break;
      case 'MAX_FLAT_PKG': amount = Math.max(v, v2 * chargeableWeight); break;
      case 'PER_BOX': amount = v * (numBoxes || 1); break;
      default: continue;
    }
    if (s.taxable && gstPercent > 0) amount *= 1 + gstPercent / 100;
    const row = { key: s.key || null, name: s.name || s.key || 'Extra charge', amount: parseFloat(amount.toFixed(2)) };
    if (s.optional && !optKeys.has(s.key)) { out.available.push(row); continue; }
    out.total += amount;
    out.lines.push(row);
  }
  return out;
}

/**
 * Opt-in "quotes only ex these zones" (priceRate.originZones, e.g. Skyline's Ex-Delhi rate card).
 * The price-chart lookup is symmetric (a Delhi->Mumbai rate also prices Mumbai->Delhi), so a carrier that only
 * quotes outward from its hub needs this. Absent/empty = no restriction (every existing carrier).
 */
/** Reverse pickup (collect from the shipper's customer): only carriers that said yes (priceRate.reversePickup) are quoted. */
export const reverseAllowed = (pr, reverse) => !reverse || pr?.reversePickup === true;

// ODA (remote area) is charged for a remote delivery pincode. On a reverse pickup the remote end can be the pickup too.
const isOdaEntry = (e) => !!(e?.isOda || e?.isODA);
export const odaApplies = (origin, dest, reverse) => isOdaEntry(dest) || (!!reverse && isOdaEntry(origin));
/**
 * A carrier whose remote-area charge has levels (V4 Cargo: ODA 1/2/3) keeps them in odaCharges.tiers = { "1": {type, perKg, minimum}, ... }.
 * The pincode's odaTier picks the level; no tiers, no tier on the pincode, or an unknown tier = the carrier's flat odaCharges, as before.
 */
export const odaTierPr = (pr, entry) => {
  const tier = entry?.odaTier, cfg = pr?.odaCharges?.tiers?.[tier];
  return tier && cfg && typeof cfg === 'object' ? { ...pr, odaCharges: { ...cfg } } : pr;
};
/** A carrier may list a pincode it only delivers to (noPickup) or only collects from (noDelivery): a lane needs the pickup end to collect and the drop end to deliver. */
export const lanePinsOpen = (origin, dest) => !origin?.noPickup && !dest?.noDelivery;
/**
 * Which remote-area (ODA) charge a lane carries. Most carriers: the delivery pincode's, as before (odaApplies + odaTierPr).
 * A carrier that sets odaCharges.bothEnds (V4 Cargo and its courier lines) also bills the PICKUP end: the origin's opaTier
 * (the carrier's own remote-at-pickup level, e.g. Rivigo's Opa bucket) or, when its list has none, the origin's ODA tier.
 * Returns { on, pr }: pr carries the delivery config in odaCharges and the pickup config in _pickupOda (summed by computeCharges).
 */
export const odaPlan = (pr, origin, dest, reverse) => {
  if (pr?.odaCharges?.bothEnds !== true) return { on: odaApplies(origin, dest, reverse), pr: odaTierPr(pr, dest) };
  const cfgOf = (tier) => { const { tiers, bothEnds, ...flat } = pr.odaCharges; return (tier && tiers?.[tier]) || flat; };
  const del = isOdaEntry(dest);
  const pickTier = origin?.opaTier || (isOdaEntry(origin) ? (origin.odaTier || 1) : 0);
  return { on: del || pickTier > 0, pr: { ...pr, odaCharges: del ? cfgOf(dest.odaTier) : {}, _pickupOda: pickTier > 0 ? cfgOf(pickTier) : null } };
};

export function originZoneAllowed(pr, originZone) {
  const zones = pr?.originZones;
  if (!Array.isArray(zones) || zones.length === 0) return true;
  const o = String(originZone || '').trim().toUpperCase();
  return zones.some((z) => String(z).trim().toUpperCase() === o);
}
