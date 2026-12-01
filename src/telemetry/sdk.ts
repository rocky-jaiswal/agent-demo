import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node'
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs'
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions'

// service.name comes from OTEL_SERVICE_NAME (set per process in package.json).
// Exporters default to http://localhost:4318 - override with OTEL_EXPORTER_OTLP_ENDPOINT.
// Nothing in here is vendor specific: point the endpoint at any OTLP backend.
const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_VERSION]: '0.1.0',
    'deployment.environment.name': process.env.DEPLOY_ENV ?? 'local',
  }),
  traceExporter: new OTLPTraceExporter(),
  metricReaders: [
    new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
      exportIntervalMillis: 10_000,
    }),
  ],
  logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
  instrumentations: [
    getNodeAutoInstrumentations({
      // too noisy for a demo, every file read / socket / DNS lookup becomes a span
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
    }),
  ],
})

sdk.start()

// Flush whatever is buffered on shutdown. The app closes its own resources
// (see lifecycle.ts) so the process exits naturally once everything drains.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    sdk.shutdown().catch((error: unknown) => console.error('telemetry shutdown failed', error))
  })
}
