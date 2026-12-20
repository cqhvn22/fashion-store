from time import perf_counter

from fastapi import Response
from prometheus_client import CONTENT_TYPE_LATEST, Histogram, generate_latest

duration = Histogram("http_server_requests_seconds", "Time to HTTP response",
                     ["method", "uri", "status"], buckets=(.005,.01,.025,.05,.1,.25,.5,1,2.5,5,10,30,60,120))


def instrument(app):
    @app.get("/metrics", include_in_schema=False)
    def metrics():
        return Response(generate_latest(), headers={"Content-Type": CONTENT_TYPE_LATEST})

    @app.middleware("http")
    async def measure(request, call_next):
        start = perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            return response
        finally:
            route = getattr(request.scope.get("route"), "path", "unknown")
            if route != "/metrics":
                duration.labels(request.method, route, str(status)).observe(perf_counter() - start)
