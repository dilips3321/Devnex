package com.devnex.server.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

@Controller
public class PageController {
	@GetMapping({"/", "/index.html"})
	public String landing() {
		return "index";
	}

	@GetMapping("/pages/{page:dashboard|ide|profile|projects|settings|login|register}.html")
	public String workspacePage(@PathVariable String page) {
		return "pages/" + page;
	}
}
