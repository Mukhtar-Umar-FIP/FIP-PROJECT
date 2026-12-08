# Introduction to Computer Networks - Week 3 notes

## Page 1: Layered models

A computer network is a set of devices that exchange data over shared communication links. To manage complexity, networking is organised in layers, where each layer provides services to the layer above and relies on the layer below.

The OSI model has seven layers: physical, data link, network, transport, session, presentation and application. The TCP/IP model used on the internet has four layers: link, internet, transport and application.

The physical layer transmits raw bits over a medium such as copper cable, optical fibre or radio. The data link layer groups bits into frames and delivers them between devices on the same local network, using MAC addresses. Ethernet and Wi-Fi are data link technologies.

Encapsulation means that each layer wraps the data from the layer above with its own header. A segment from the transport layer is placed inside an IP packet, which is in turn placed inside an Ethernet frame.

## Page 2: The network and transport layers

The network layer moves packets between different networks. The Internet Protocol (IP) gives every interface an address. An IPv4 address is 32 bits long and is usually written as four decimal numbers, for example 192.168.1.10. IPv6 addresses are 128 bits long, which solves the shortage of IPv4 addresses.

Routers forward packets towards their destination by looking up the destination address in a routing table. Each router makes an independent decision, so packets from the same message can take different paths.

The transport layer provides communication between processes, identified by port numbers. TCP (Transmission Control Protocol) is connection-oriented and reliable: it opens a connection with a three-way handshake (SYN, SYN-ACK, ACK), numbers every byte, retransmits lost segments and delivers data in order. TCP also uses flow control and congestion control so that it does not overwhelm the receiver or the network.

UDP (User Datagram Protocol) is connectionless and does not guarantee delivery or ordering. It has a smaller header and lower delay, so it is used for video calls, online games and DNS queries, where speed matters more than perfect reliability.

## Page 3: The application layer

The Domain Name System (DNS) translates human-readable names such as example.com into IP addresses. A client first asks a recursive resolver, which queries root servers, top-level domain servers and authoritative servers in turn, and caches the answers for the time given by their TTL.

HTTP is the protocol of the web. A client sends a request with a method such as GET or POST, and the server replies with a status code: 200 means OK, 404 means Not Found and 500 means an internal server error. HTTPS is HTTP carried over TLS, which encrypts the traffic and lets the client verify the server's identity with a certificate.

DHCP (Dynamic Host Configuration Protocol) automatically gives a device an IP address, subnet mask, default gateway and DNS server when it joins a network. NAT (Network Address Translation) lets many devices on a private network share one public IPv4 address.

Exam tip: be able to compare TCP and UDP, and to explain what happens, layer by layer, when you type a web address into a browser.
