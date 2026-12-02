
const express = require('express');
const {
  getHistoricalRates,
  getRealTimeRates
} = require('dukascopy-node');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

const cache = new Map();

app.get('/', (req, res) => {
  res.json({
    service: 'CHART WALL GOLD DATA',
    instrument: 'XAUUSD',
    status: 'online',
    endpoints: [
      '/health',
      '/api/xauusd?timeframe=m1&days=1',
      '/api/xauusd?timeframe=m15&days=7'
    ]
  });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'CHART WALL GOLD DATA',
    time: new Date().toISOString()
  });
});

app.get('/api/xauusd', async (req, res) => {
  try {
    const timeframe = req.query.timeframe || 'm1';
    const days = Number(req.query.days || 1);

    if (!['m1', 'm15'].includes(timeframe)) {
      return res.status(400).json({
        error: 'Timeframe must be m1 or m15'
      });
    }

    if (!Number.isInteger(days) || days < 1 || days > 90) {
      return res.status(400).json({
        error: 'Days must be between 1 and 90'
      });
    }

    const cacheKey = `${timeframe}-${days}`;
    const cached = cache.get(cacheKey);

    if (cached && Date.now() - cached.time < 30000) {
      return res.json({
        ...cached.data,
        cached: true
      });
    }

    const end = new Date();
    const start = new Date(
      end.getTime() - days * 24 * 60 * 60 * 1000
    );

    const history = await getHistoricalRates({
      instrument: 'xauusd',
      dates: {
        from: start,
        to: end
      },
      timeframe,
      format: 'json',
      priceType: 'bid',
      volumes: true,
      batchSize: 5,
      pauseBetweenBatchesMs: 1000,
      retryCount: 2
    });

    const latest = await getRealTimeRates({
      instrument: 'xauusd',
      timeframe,
      format: 'json',
      last: 3,
      priceType: 'bid',
      volumes: true
    });

    const combined = new Map();

    for (const candle of history) {
      combined.set(candle.timestamp, candle);
    }

    for (const candle of latest) {
      combined.set(candle.timestamp, candle);
    }

    const candles = Array.from(combined.values())
      .sort((a, b) => a.timestamp - b.timestamp);

    const result = {
      instrument: 'XAUUSD',
      timeframe,
      source: 'Dukascopy',
      priceType: 'bid',
      count: candles.length,
      updatedAt: new Date().toISOString(),
      candles
    };

    cache.set(cacheKey, {
      time: Date.now(),
      data: result
    });

    res.json(result);

  } catch (error) {
    console.error('DATA ERROR:', error);

    res.status(500).json({
      error: 'Could not retrieve gold market data',
      details: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`CHART WALL DATA running on port ${PORT}`);
});
