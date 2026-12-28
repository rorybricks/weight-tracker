FROM docker.io/library/alpine:3.23

RUN apk add --no-cache busybox-extras

COPY weight-tracker.html /www/index.html
COPY manifest.webmanifest sw.js /www/
COPY icons/ /www/icons/
COPY httpd.conf /etc/weight-tracker-httpd.conf

RUN chmod -R a+rX /www && chmod 0444 /etc/weight-tracker-httpd.conf

USER 65534:65534
EXPOSE 8080

CMD ["/bin/busybox-extras", "httpd", "-f", "-p", "8080", "-h", "/www", "-c", "/etc/weight-tracker-httpd.conf"]
