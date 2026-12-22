// Package clientip finds the address a request came from behind trusted proxies.
package clientip

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

func Trusted(v string, proxies []netip.Prefix) bool {
	a, err := netip.ParseAddr(v)
	if err != nil {
		return false
	}
	a = a.Unmap()
	for _, p := range proxies {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

func Peer(r *http.Request) string {
	peer, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return peer
}

// Of is the TCP peer, or with a client IP header the rightmost address in it that is not
// one of the trusted proxies: proxies append to X-Forwarded-For, so everything left of the hop
// our own proxy added is whatever the client sent. With trusted proxies configured, the header
// counts only when the peer is one of them.
func Of(r *http.Request, header string, proxies []netip.Prefix) string {
	peer := Peer(r)
	if header == "" || (len(proxies) > 0 && !Trusted(peer, proxies)) {
		return peer
	}
	var hops []string
	for _, v := range r.Header.Values(header) {
		for h := range strings.SplitSeq(v, ",") {
			if h = strings.TrimSpace(h); h != "" {
				hops = append(hops, h)
			}
		}
	}
	if len(hops) == 0 {
		return peer
	}
	for i := len(hops) - 1; i > 0; i-- {
		if !Trusted(hops[i], proxies) {
			return hops[i]
		}
	}
	return hops[0]
}

// RateKey is the client address as a rate limit key: IPv6 clients usually hold a whole /64.
func RateKey(ip string) string {
	a, err := netip.ParseAddr(ip)
	if err != nil {
		return ip
	}
	if a = a.Unmap(); a.Is6() {
		return netip.PrefixFrom(a, 64).Masked().String()
	}
	return a.String()
}
