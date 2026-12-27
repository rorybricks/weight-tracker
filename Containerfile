FROM docker.io/library/alpine:3.23

RUN apk add --no-cache busybox-extras

COPY weight-tracker.html /www/index.html
RUN chmod 0444 /www/index.html

USER 65534:65534
EXPOSE 8080

CMD ["/bin/busybox-extras", "httpd", "-f", "-p", "8080", "-h", "/www"]
