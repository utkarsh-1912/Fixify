// Technical Indicator Calculations Library for FIXify Multi-Algo Trade Studio

export function calculateSMA(data, period) {
  const sma = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      sma.push(null);
    } else {
      let sum = 0;
      for (let j = 0; j < period; j++) {
        sum += data[i - j].close;
      }
      sma.push(parseFloat((sum / period).toFixed(4)));
    }
  }
  return sma;
}

export function calculateEMA(data, period) {
  const ema = [];
  if (data.length === 0) return ema;
  const multiplier = 2 / (period + 1);
  
  // First value is SMA
  let sum = 0;
  for (let i = 0; i < Math.min(period, data.length); i++) {
    sum += data[i].close;
  }
  const initialSMA = sum / Math.min(period, data.length);
  
  let currentEMA = initialSMA;
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      ema.push(null);
    } else if (i === period - 1) {
      ema.push(parseFloat(initialSMA.toFixed(4)));
    } else {
      currentEMA = (data[i].close - currentEMA) * multiplier + currentEMA;
      ema.push(parseFloat(currentEMA.toFixed(4)));
    }
  }
  return ema;
}

// RSI from Wilder averages: no losses => 100, no movement at all => 50 (neutral).
function rsiFrom(avgGain, avgLoss) {
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  return parseFloat((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
}

export function calculateRSI(data, period = 14) {
  const rsi = [];
  if (data.length <= period) {
    return new Array(data.length).fill(null);
  }
  
  let gains = 0;
  let losses = 0;
  
  // First gains and losses
  for (let i = 1; i <= period; i++) {
    const diff = data[i].close - data[i - 1].close;
    if (diff > 0) {
      gains += diff;
    } else {
      losses -= diff;
    }
  }
  
  let avgGain = gains / period;
  let avgLoss = losses / period;
  
  for (let i = 0; i < data.length; i++) {
    if (i < period) {
      rsi.push(null);
    } else if (i === period) {
      rsi.push(rsiFrom(avgGain, avgLoss));
    } else {
      const diff = data[i].close - data[i - 1].close;
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      
      rsi.push(rsiFrom(avgGain, avgLoss));
    }
  }
  return rsi;
}

export function calculateMACD(data, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const fastEMA = calculateEMA(data, fastPeriod);
  const slowEMA = calculateEMA(data, slowPeriod);
  
  const macdLine = [];
  for (let i = 0; i < data.length; i++) {
    if (fastEMA[i] === null || slowEMA[i] === null) {
      macdLine.push(null);
    } else {
      macdLine.push(parseFloat((fastEMA[i] - slowEMA[i]).toFixed(4)));
    }
  }
  
  // Calculate Signal Line (EMA of MACD Line)
  const firstValidIdx = macdLine.findIndex(x => x !== null);
  const signalLine = new Array(data.length).fill(null);
  const histogram = new Array(data.length).fill(null);
  
  if (firstValidIdx !== -1 && data.length - firstValidIdx >= signalPeriod) {
    const macdSub = macdLine.slice(firstValidIdx).map(x => ({ close: x }));
    const signalSub = calculateEMA(macdSub, signalPeriod);
    
    for (let i = 0; i < signalSub.length; i++) {
      const targetIdx = firstValidIdx + i;
      signalLine[targetIdx] = signalSub[i];
      if (macdLine[targetIdx] !== null && signalLine[targetIdx] !== null) {
        histogram[targetIdx] = parseFloat((macdLine[targetIdx] - signalLine[targetIdx]).toFixed(4));
      }
    }
  }
  
  return { macdLine, signalLine, histogram };
}

export function calculateBollingerBands(data, period = 20, multiplier = 2) {
  const middle = calculateSMA(data, period);
  const upper = [];
  const lower = [];
  
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      upper.push(null);
      lower.push(null);
    } else {
      let sumSqDiff = 0;
      const mid = middle[i];
      for (let j = 0; j < period; j++) {
        sumSqDiff += Math.pow(data[i - j].close - mid, 2);
      }
      const stdDev = Math.sqrt(sumSqDiff / period);
      upper.push(parseFloat((mid + (multiplier * stdDev)).toFixed(4)));
      lower.push(parseFloat((mid - (multiplier * stdDev)).toFixed(4)));
    }
  }
  return { middle, upper, lower };
}
